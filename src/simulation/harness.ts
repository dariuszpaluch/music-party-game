import fc from 'fast-check';
import { constants } from 'http2';
import { isDeepStrictEqual } from 'util';

import { nextDeadline } from '../server/game/clock';
import type { ClockTimer } from '../server/game/clockTimer';
import type { GameState, Table } from '../server/game/state';
import { createFakeMusic } from '../server/music/fakeMusic';
import { startTestParty } from '../server/testing/testParty';
import type { CollectionCode } from '../shared/collections';
import { MAX_TARGET, MIN_TARGET, PLAYER_KEY_HEADER, type JoinedPlayer } from '../shared/game';
import type { HostActionRow } from '../shared/hostActions';
import { openTvWithSound } from './songFileTv';
import { BIG_COLLECTIONS, createFakeSongData, musicDirOf, SMALL_COLLECTIONS, spotifyFails } from './testCollections';

const CLOCK_MS = 60 * 60 * 1000;
const STEAL_WINDOW_MS = 30 * 60 * 1000;
const SMALL_TARGET = MIN_TARGET + 1;
const START_MS = Date.UTC(2026, 0, 1, 20);
const SPEAKER = 'sonos-salon';

const MAX_COVER_WAIT_MS = 5_000;
const PNG_START = Buffer.from('\x89PNG\r\n\x1a\n', 'latin1');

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

/** The cards still to come, in order. A queued song the fake Spotify cannot play is left out. */
export const queueIds = ({ deck, upcoming }: Table): string[] => [
  ...deck.map(({ songId }) => songId),
  ...upcoming.filter((songId) => !spotifyFails(songId)),
];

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
  /** Every Song file event that the TV got since the start, as text. Throws when the TV lost its stream. */
  songFileEvents: () => string;
  /** With a token it is a phone's request, without one the host's. */
  send: (apiPath: string, body?: object, playerKey?: string, method?: HostActionRow['method']) => Promise<Response>;
  /** Starts the Intro and ends it at once. */
  start: () => Promise<Response>;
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
    ].map(({ songId }) => songId),
    ...(table?.upcoming ?? []),
  ]);

export const startSim = async (
  setup: GameSetup,
  collectionsDir: string,
  invariants: readonly Invariant[],
): Promise<Sim> => {
  let nowMs = START_MS;
  let clockTimer: ClockTimer | undefined;
  const closing = new AbortController();
  const party = await startTestParty({
    music: { ...createFakeMusic(), track: createFakeSongData() },
    collectionsDir,
    musicDir: musicDirOf(collectionsDir),
    readCover: async () => PNG_START,
    random: seededRandom(setup.appSeed),
    stealMs: setup.stealWindow ? STEAL_WINDOW_MS : 0,
    clockMs: CLOCK_MS,
    now: () => new Date(nowMs),
    onClockTimer: (armed) => {
      clockTimer = armed;
    },
  });

  const { url, game, join, loginToSpotify, whenDeckIdle } = party;

  const stop = (): Promise<void> => {
    closing.abort();

    return party.stop();
  };

  const isCoverMissing = async (): Promise<boolean> => {
    const { phase, table } = await game();

    return (
      phase === 'playing' &&
      table?.turn.step === 'revealed' &&
      table.order.length > 0 &&
      table.turn.card.sources.file !== undefined &&
      table.turn.cover === null
    );
  };

  const waitForCover = async (): Promise<void> => {
    const giveUpAt = Date.now() + MAX_COVER_WAIT_MS;

    while (await isCoverMissing()) {
      if (Date.now() > giveUpAt) {
        throw new Error('simulator: the cover of the Song file did not come after the Reveal');
      }

      await waitOneTickForClockTimer();
    }
  };

  const settle = async (): Promise<void> => {
    await waitOneTickForClockTimer();
    await whenDeckIdle();
    await waitForCover();
  };

  const send = (
    apiPath: string,
    body: object = {},
    playerKey?: string,
    method: HostActionRow['method'] = 'post',
  ): Promise<Response> =>
    fetch(`${url}/api${apiPath}`, {
      method: method.toUpperCase(),
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json', ...(playerKey ? { [PLAYER_KEY_HEADER]: playerKey } : {}) },
      body: method === 'get' ? undefined : JSON.stringify(body),
    });

  const read = async (apiPath: string, playerKey?: string): Promise<string> => {
    const res = await fetch(`${url}/api${apiPath}`, { headers: playerKey ? { [PLAYER_KEY_HEADER]: playerKey } : {} });
    const body = await res.text();

    if (res.status >= constants.HTTP_STATUS_BAD_REQUEST) {
      throw new Error(`GET ${apiPath} answered ${res.status} ${body}`);
    }

    return body;
  };

  const ok = async (res: Promise<Response>): Promise<void> => {
    const done = await res;
    const body = await done.text();

    if (done.status >= constants.HTTP_STATUS_BAD_REQUEST) {
      throw new Error(`set-up failed: ${done.url} ${done.status} ${body}`);
    }
  };

  try {
    const joinedPlayers: JoinedPlayer[] = [];

    for (let i = 0; i < setup.players; i += 1) {
      joinedPlayers.push(await join(`Gracz ${i + 1}`));
    }

    for (let i = 0; i < setup.phoneless; i += 1) {
      await ok(send('/host/players', { name: `Stół ${i + 1}` }));
    }

    const songFileEvents = await openTvWithSound(url, closing.signal);
    await loginToSpotify();
    await ok(send('/host/music/speaker', { deviceId: SPEAKER }));
    await ok(send('/host/collections', { picked: setup.collections }));
    await ok(send('/host/game/target', { target: setup.target }));
    await ok(party.start());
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
      songFileEvents,
      send,
      start: party.start,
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
      const status = res?.status ?? constants.HTTP_STATUS_OK;
      const answer = `${label} answered ${status} ${(await res?.text()) ?? ''}`;

      if (status >= constants.HTTP_STATUS_INTERNAL_SERVER_ERROR) {
        throw new Error(answer);
      }

      const refused = status >= constants.HTTP_STATUS_BAD_REQUEST;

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
