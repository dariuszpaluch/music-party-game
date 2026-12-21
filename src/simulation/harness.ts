import fc from 'fast-check';
import { mkdtemp, writeFile } from 'fs/promises';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';
import { isDeepStrictEqual } from 'util';

import { createApp, stopApp, whenDeckIdle } from '../server/app';
import { KvStore } from '../server/core';
import { nextDeadline } from '../server/game/clock';
import type { ClockTimer } from '../server/game/clockTimer';
import { createGameDocument } from '../server/game/gameStore';
import type { GameState, Table } from '../server/game/state';
import { createFakeMusic } from '../server/music/fakeMusic';
import { MusicError, type MusicBackend } from '../server/music/musicPlayer';
import type { CollectionCode } from '../shared/collections';
import { MAX_TARGET, MIN_TARGET, type JoinedPlayer } from '../shared/game';

const CLOCK_MS = 60 * 60 * 1000;
const STEAL_WINDOW_MS = 30 * 60 * 1000;
const SMALL_TARGET = MIN_TARGET + 1;
const START_MS = Date.UTC(2026, 0, 1, 20);
const SPEAKER = 'sonos-salon';
const HTTP_BAD_REQUEST = 400;
const HTTP_SERVER_ERROR = 500;

const TEST_COLLECTIONS: { code: CollectionCode; from: number; to: number; linkOnly?: boolean }[] = [
  { code: 'sim-big-1', from: 0, to: 150 },
  { code: 'sim-big-2', from: 100, to: 250 },
  { code: 'sim-small', from: 1000, to: 1010 },
  { code: 'sim-links-big', from: 2000, to: 2150, linkOnly: true },
  { code: 'sim-links-small', from: 3000, to: 3010, linkOnly: true },
];
const BIG_COLLECTIONS: CollectionCode[] = ['sim-big-1', 'sim-big-2', 'sim-links-big'];
const SMALL_COLLECTIONS: CollectionCode[] = ['sim-small', 'sim-links-small'];
const MAX_SMALL_COLLECTION_PLAYERS = 8;

/**
 * `players` have phones; `phoneless` more players are added by the host, who plays for them on the TV.
 * Without `stealWindow` the Answer reveals at once. `appSeed` drives the deck order and the turn order.
 */
export type GameSetup = {
  players: number;
  phoneless: number;
  target: number;
  collections: CollectionCode[];
  stealWindow: boolean;
  appSeed: number;
};

export const gameSetupArb: fc.Arbitrary<GameSetup> = fc
  .record({
    players: fc.oneof(
      { arbitrary: fc.integer({ min: 2, max: 3 }), weight: 2 },
      { arbitrary: fc.integer({ min: 2, max: 8 }), weight: 1 },
    ),
    phoneless: fc.oneof(
      { arbitrary: fc.constant(0), weight: 2 },
      { arbitrary: fc.integer({ min: 1, max: 2 }), weight: 1 },
    ),
    target: fc.oneof(
      { arbitrary: fc.integer({ min: MIN_TARGET, max: SMALL_TARGET }), weight: 2 },
      { arbitrary: fc.integer({ min: MIN_TARGET, max: MAX_TARGET }), weight: 1 },
    ),
    collections: fc.oneof(
      { arbitrary: fc.subarray(BIG_COLLECTIONS, { minLength: 1 }), weight: 4 },
      { arbitrary: fc.constantFrom(...SMALL_COLLECTIONS.map((code) => [code])), weight: 1 },
    ),
    stealWindow: fc.oneof({ arbitrary: fc.constant(true), weight: 2 }, { arbitrary: fc.constant(false), weight: 1 }),
    appSeed: fc.noShrink(fc.integer()),
  })
  .map((setup) =>
    SMALL_COLLECTIONS.includes(setup.collections[0]) && setup.players + setup.phoneless > MAX_SMALL_COLLECTION_PLAYERS
      ? { ...setup, phoneless: Math.max(0, MAX_SMALL_COLLECTION_PLAYERS - setup.players) }
      : setup,
  );

const yearOf = (n: number): number => 1950 + ((n * 37) % 70);
const linkOf = (n: number): string => `https://open.spotify.com/track/T${String(n).padStart(21, '0')}`;
const numberOf = (spotifyId: string): number => Number(spotifyId.slice(1));

export const spotifyFails = (spotifyId: string): boolean =>
  numberOf(spotifyId) >= 2000 && numberOf(spotifyId) % 11 === 5;

/** The cards still to come, in order. A queued song the fake Spotify cannot play is left out. */
export const queueIds = ({ deck, upcoming }: Table): string[] => [
  ...deck.map(({ spotifyId }) => spotifyId),
  ...upcoming.filter((spotifyId) => !spotifyFails(spotifyId)),
];

const spotifyFlaky = (spotifyId: string): boolean => numberOf(spotifyId) >= 2000 && numberOf(spotifyId) % 11 === 7;

const createFakeSongData = (): MusicBackend['track'] => {
  const failedOnce = new Set<string>();

  return async (spotifyId) => {
    if (spotifyFlaky(spotifyId) && !failedOnce.has(spotifyId)) {
      failedOnce.add(spotifyId);

      throw new MusicError('failed');
    }

    const n = numberOf(spotifyId);
    const id = String(n).padStart(4, '0');

    return spotifyFails(spotifyId) ? null : { title: `Song-${id}`, artist: `Artist-${id}`, year: yearOf(n) };
  };
};

export const writeTestCollections = async (): Promise<string> => {
  const dir = await mkdtemp(path.join(tmpdir(), 'music-party-sim-'));
  await Promise.all(
    TEST_COLLECTIONS.map(({ code, from, to, linkOnly }) => {
      const rows = Array.from({ length: to - from }, (_, i) => {
        const n = from + i;
        const year = yearOf(n);
        const id = String(n).padStart(4, '0');

        return `${n},Artist-${id},Song-${id},${year},card,${linkOf(n)}`;
      });

      return writeFile(
        path.join(dir, `${code}.csv`),
        linkOnly
          ? ['spotify', ...Array.from({ length: to - from }, (_, i) => linkOf(from + i))].join('\n')
          : ['card,artist,title,year,year_source,spotify', ...rows].join('\n'),
      );
    }),
  );

  return dir;
};

const waitOneTickForClockTimer = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 0));

const seededRandom = (seed: number): (() => number) => {
  let a = seed >>> 0;

  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** Throws when the rule is broken. `before` is the stored game before the move (undefined at the start of a game). */
export type Invariant = (state: GameState, sim: Sim, before?: GameState, quick?: boolean) => void | Promise<void>;

export const checkInvariants = async (state: GameState, sim: Sim, before?: GameState, quick = false): Promise<void> => {
  for (const invariant of sim.invariants) {
    await invariant(state, sim, before, quick);
  }
};

export type Sim = {
  /** In join order, phones that joined a running game last. A joined player stays here when the host removes them. Phoneless players are not here. */
  joinedPlayers: JoinedPlayer[];
  readonly cards: ReadonlySet<string>;
  setCards: (cards: ReadonlySet<string>) => void;
  invariants: readonly Invariant[];
  stealWindow: boolean;
  readonly lastMove: string;
  setLastMove: (kind: string) => void;
  game: () => Promise<GameState>;
  read: (apiPath: string, playerKey?: string) => Promise<string>;
  /** With a token it is a phone's request, without one the host's. */
  send: (apiPath: string, body?: object, playerKey?: string, method?: 'POST' | 'DELETE') => Promise<Response>;
  clockRunsOut: () => Promise<boolean>;
  /** Milliseconds since 1970. */
  now: () => number;
  /** Time that passes without a clock running out: a paused game, or a part of the time left. */
  passTime: (ms: number) => Promise<void>;
  settle: () => Promise<void>;
  stop: () => Promise<void>;
};

export const joinedPlayersInGame = (sim: Sim, state: GameState): JoinedPlayer[] =>
  sim.joinedPlayers.filter(({ playerId }) => state.players.some(({ id }) => id === playerId));

export const cardsOf = ({ table, players }: GameState): Set<string> =>
  new Set([
    ...[
      ...(table?.deck ?? []),
      ...players.flatMap(({ timeline }) => timeline),
      ...(table ? [table.turn.card] : []),
    ].map(({ spotifyId }) => spotifyId),
    ...(table?.upcoming ?? []),
  ]);

export const startSim = async (
  setup: GameSetup,
  collectionsDir: string,
  invariants: readonly Invariant[],
): Promise<Sim> => {
  const store = new KvStore(':memory:');
  let nowMs = START_MS;
  let clockTimer: ClockTimer | undefined;
  const app = createApp({
    store,
    rootDir: path.join(__dirname, '../..'),
    version: 'test',
    pageAssets: () => ({ js: '/x.js', css: [] }),
    music: { ...createFakeMusic(), track: createFakeSongData() },
    collectionsDir,
    random: seededRandom(setup.appSeed),
    stealMs: setup.stealWindow ? STEAL_WINDOW_MS : 0,
    clockMs: CLOCK_MS,
    now: () => new Date(nowMs),
    onClockTimer: (armed) => {
      clockTimer = armed;
    },
  });
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const stop = async (): Promise<void> => {
    stopApp(app);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
  };

  const settle = async (): Promise<void> => {
    await waitOneTickForClockTimer();
    await whenDeckIdle(app);
  };

  const send = (
    apiPath: string,
    body: object = {},
    playerKey?: string,
    method: 'POST' | 'DELETE' = 'POST',
  ): Promise<Response> =>
    fetch(`${url}/api${apiPath}`, {
      method,
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json', ...(playerKey ? { 'X-Player-Key': playerKey } : {}) },
      body: JSON.stringify(body),
    });

  const read = async (apiPath: string, playerKey?: string): Promise<string> => {
    const res = await fetch(`${url}/api${apiPath}`, { headers: playerKey ? { 'X-Player-Key': playerKey } : {} });
    const body = await res.text();

    if (res.status >= HTTP_BAD_REQUEST) {
      throw new Error(`GET ${apiPath} answered ${res.status} ${body}`);
    }

    return body;
  };

  const game = (): Promise<GameState> => createGameDocument(store).get();

  const ok = async (res: Promise<Response>): Promise<string> => {
    const done = await res;
    const body = await done.text();

    if (done.status >= HTTP_BAD_REQUEST) {
      throw new Error(`set-up failed: ${done.url} ${done.status} ${body}`);
    }

    return body;
  };

  try {
    const joinedPlayers: JoinedPlayer[] = [];

    for (let i = 0; i < setup.players; i += 1) {
      joinedPlayers.push(JSON.parse(await ok(send('/join', { name: `Gracz ${i + 1}` }))) as JoinedPlayer);
    }

    for (let i = 0; i < setup.phoneless; i += 1) {
      await ok(send('/host/players', { name: `Stół ${i + 1}` }));
    }

    const login = await fetch(`${url}/api/host/spotify/login`, { redirect: 'manual' });
    await login.text();
    const callback = new URL(login.headers.get('location') ?? '');
    await ok(fetch(`${url}${callback.pathname}${callback.search}`, { redirect: 'manual' }));
    await ok(send('/host/music/speaker', { deviceId: SPEAKER }));
    await ok(send('/host/collections', { picked: setup.collections }));
    await ok(send('/host/game/target', { target: setup.target }));
    await ok(send('/host/game/start'));
    await settle();

    const clockRunsOut = async (): Promise<boolean> => {
      const at = nextDeadline(await game());

      if (at === null) {
        return false;
      }

      if (!clockTimer) {
        throw new Error('simulator: the game has a deadline but the app armed no ClockTimer');
      }

      nowMs = Math.max(nowMs, at);
      await clockTimer.sync();
      await waitOneTickForClockTimer();
      const left = nextDeadline(await game());

      if (left !== null && left <= nowMs) {
        throw new Error('the ClockTimer did not apply the rule of the clock that ran out');
      }

      return true;
    };

    const passTime = async (ms: number): Promise<void> => {
      nowMs += ms;
      await clockTimer?.sync();
      await waitOneTickForClockTimer();
    };

    let cards: ReadonlySet<string> = cardsOf(await game());
    let lastMove = '';
    const sim: Sim = {
      joinedPlayers,
      get cards() {
        return cards;
      },
      setCards: (next) => {
        cards = next;
      },
      invariants,
      stealWindow: setup.stealWindow,
      get lastMove() {
        return lastMove;
      },
      setLastMove: (kind) => {
        lastMove = kind;
      },
      game,
      read,
      send,
      clockRunsOut,
      now: () => nowMs,
      passTime,
      settle,
      stop,
    };
    await checkInvariants(await game(), sim);

    return sim;
  } catch (error) {
    await stop();

    throw error;
  }
};

/**
 * `refused` is a 4xx and stores nothing. `changes` throws when the games before and after do not show what an accepted
 * move must change. Without it an accepted move that stores nothing would pass.
 */
export type Sent = {
  /** None for a move that sends nothing (a clock that runs out), then `expect` is `ok`. */
  res?: Response;
  expect: 'ok' | 'refused';
  changes?: (before: GameState, after: GameState) => void;
  /** The kind the rules treat the move as, when the label hides it: a move that sends different routes. */
  kind?: string;
};

export const switchedOffCount = async (sim: Sim): Promise<number> =>
  (JSON.parse(await sim.read('/host/songs/switched-off-count')) as { count: number }).count;

const lastSeen = new WeakMap<Sim, GameState>();

export const latestGame = async (sim: Sim): Promise<GameState> => lastSeen.get(sim) ?? sim.game();

export type SimCommand = fc.AsyncCommand<object, Sim>;

export type MoveCount = { accepted: number; refused: number };

export const moveCounts = new Map<string, MoveCount>();

const count = (label: string, outcome: keyof MoveCount): void => {
  const kind = label.split('(')[0];
  const counts = moveCounts.get(kind) ?? { accepted: 0, refused: 0 };
  counts[outcome] += 1;
  moveCounts.set(kind, counts);
};

/**
 * Always runs, so any shrunk move list is a valid game. After it: no 5xx, the expected answer, an unchanged game after
 * a refusal, the change an accepted move promised, and every invariant. `quick` skips the costly invariants.
 */
export const move = (
  label: string,
  act: (sim: Sim, state: GameState) => Promise<Sent | null>,
  quick = false,
): SimCommand => ({
  check: () => true,
  run: async (_model, sim) => {
    const before = lastSeen.get(sim) ?? (await sim.game());
    lastSeen.delete(sim);
    sim.setLastMove(label.split('(')[0]);
    const sent = await act(sim, before);
    await sim.settle();

    if (sent?.kind) {
      sim.setLastMove(sent.kind);
    }

    let after: GameState | undefined;
    const readAfter = async (): Promise<GameState> => (after ??= await sim.game());

    if (sent) {
      const { res, expect, changes } = sent;
      const status = res?.status ?? 200;
      const answer = `${label} answered ${status} ${(await res?.text()) ?? ''}`;

      if (status >= HTTP_SERVER_ERROR) {
        throw new Error(answer);
      }

      const refused = status >= HTTP_BAD_REQUEST;

      if (refused !== (expect === 'refused')) {
        throw new Error(`${answer}, expected: ${expect}`);
      }

      if (refused && !isDeepStrictEqual(await readAfter(), before)) {
        throw new Error(`${answer}, but the game changed`);
      }

      if (!refused && changes) {
        try {
          changes(before, await readAfter());
        } catch (error) {
          throw new Error(`${answer}, but ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      count(label, refused ? 'refused' : 'accepted');

      if (refused) {
        lastSeen.set(sim, before);

        return;
      }
    } else {
      return;
    }

    lastSeen.set(sim, await readAfter());
    await checkInvariants(await readAfter(), sim, before, quick);
  },
  toString: () => label,
});
