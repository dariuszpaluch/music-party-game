// The game simulator: one game of Music Party over the real HTTP API, with no browser and no real time. The test builds
// one `Sim` per game; each move (see `turnMoves.ts`) goes through `move`, which checks the answer and the invariants.
import { KvStore } from '@home/core';
import fc from 'fast-check';
import { mkdtemp, writeFile } from 'fs/promises';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';
import { isDeepStrictEqual } from 'util';

import { createApp, stopApp } from '../server/app';
import { nextDeadline } from '../server/game/clock';
import type { ClockTimer } from '../server/game/clockTimer';
import { createGameDocument } from '../server/game/gameStore';
import type { GameState } from '../server/game/state';
import { createFakeMusic } from '../server/music/fakeMusic';
import type { EditionCode } from '../shared/decks';
import { MAX_TARGET, MIN_TARGET, type Seat } from '../shared/game';

/** Longer than any run: the clock timer never fires by itself, only a "clock runs out" move ends a clock. */
const CLOCK_MS = 60 * 60 * 1000;
/** The steal window of a game that has one: also longer than any run, the window ends only by a move. */
const STEAL_WINDOW_MS = 30 * 60 * 1000;
const SMALL_TARGET = MIN_TARGET + 1;
const START_MS = Date.UTC(2026, 0, 1, 20);
const SPEAKER = 'sonos-salon';
const HTTP_BAD_REQUEST = 400;
const HTTP_SERVER_ERROR = 500;

/** Generated test songs: two big editions (they share 50 songs) and one small one that runs out. */
const TEST_DECKS: { code: EditionCode; from: number; to: number }[] = [
  { code: 'aaae0008', from: 0, to: 150 },
  { code: 'aaae0010', from: 100, to: 250 },
  { code: 'aaae0017', from: 1000, to: 1010 },
];
const BIG_DECKS: EditionCode[] = ['aaae0008', 'aaae0010'];
const SMALL_DECKS: EditionCode[] = ['aaae0017'];
const MAX_SMALL_DECK_PLAYERS = 8;

/**
 * How one game starts. `players` have phones; `phoneless` more players are added by the host (the host plays for them
 * on the TV). `stealWindow`: the lock-in opens a real steal window; without it the lock-in reveals at once.
 * `appSeed` drives the app's random: the deck order and the turn order.
 */
export type GameSetup = {
  players: number;
  phoneless: number;
  target: number;
  editions: EditionCode[];
  stealWindow: boolean;
  appSeed: number;
};

/** 2-8 players (mostly 2-3) with phones and 0-2 without, a target of 5-15 cards; most games get a deck big enough for the whole run. */
export const gameSetupArb: fc.Arbitrary<GameSetup> = fc
  .record({
    // Often 2 or 3 players: each gets many turns, so tokens can reach the cap within one run of moves
    players: fc.oneof(
      { arbitrary: fc.integer({ min: 2, max: 3 }), weight: 2 },
      { arbitrary: fc.integer({ min: 2, max: 8 }), weight: 1 },
    ),
    // The host adds a player or two for the TV in about a third of the games (10 players at most: 8 + 2)
    phoneless: fc.oneof(
      { arbitrary: fc.constant(0), weight: 2 },
      { arbitrary: fc.integer({ min: 1, max: 2 }), weight: 1 },
    ),
    // Small targets often: with a big one a game of 150 moves seldom reaches the end
    target: fc.oneof(
      { arbitrary: fc.integer({ min: MIN_TARGET, max: SMALL_TARGET }), weight: 2 },
      { arbitrary: fc.integer({ min: MIN_TARGET, max: MAX_TARGET }), weight: 1 },
    ),
    editions: fc.oneof(
      { arbitrary: fc.subarray(BIG_DECKS, { minLength: 1 }), weight: 4 },
      { arbitrary: fc.constant(SMALL_DECKS), weight: 1 },
    ),
    stealWindow: fc.oneof({ arbitrary: fc.constant(true), weight: 2 }, { arbitrary: fc.constant(false), weight: 1 }),
    // Not shrunk: another seed deals other cards, so the same moves would play another game
    appSeed: fc.noShrink(fc.integer()),
  })
  .map((setup) =>
    // The small deck has 10 songs: every player needs a start card and the game one more
    SMALL_DECKS.includes(setup.editions[0]) && setup.players + setup.phoneless > MAX_SMALL_DECK_PLAYERS
      ? { ...setup, phoneless: Math.max(0, MAX_SMALL_DECK_PLAYERS - setup.players) }
      : setup,
  );

/**
 * Writes the generated edition files (many same years, so the same-year rules get used too).
 * @returns the folder; remove it with `rm` after the run.
 */
export const writeTestDecks = async (): Promise<string> => {
  const dir = await mkdtemp(path.join(tmpdir(), 'music-party-sim-'));
  await Promise.all(
    TEST_DECKS.map(({ code, from, to }) => {
      const rows = Array.from({ length: to - from }, (_, i) => {
        const n = from + i;
        const year = 1950 + ((n * 37) % 70);
        // Padded: no title or artist is part of another one, so a leak check can search the bare text
        const id = String(n).padStart(4, '0');
        return `${n},Artist-${id},Song-${id},${year},card,https://open.spotify.com/track/T${String(n).padStart(21, '0')}`;
      });
      return writeFile(
        path.join(dir, `${code}-sim.csv`),
        ['card,artist,title,year,year_source,spotify', ...rows].join('\n'),
      );
    }),
  );
  return dir;
};

/**
 * A seeded random function (mulberry32): the same seed gives the same numbers.
 * @param seed - Any integer.
 * @returns numbers in [0, 1).
 */
const seededRandom = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * A rule that must hold after every move. It throws with what is wrong. `before` is the stored game before the move
 * (undefined at the start of a game): a rule about a change reads it, so no rule keeps a "last game" of its own.
 */
export type Invariant = (state: GameState, sim: Sim, before?: GameState, quick?: boolean) => void | Promise<void>;

/**
 * Runs every invariant of the game, one after the other.
 * @param state - The stored game.
 * @param sim - The game.
 * @param before - The stored game before the move.
 * @param quick - A quick move: an invariant may skip its costly part (a view of every phone), but must still follow the game.
 */
export const checkInvariants = async (state: GameState, sim: Sim, before?: GameState, quick = false): Promise<void> => {
  for (const invariant of sim.invariants) await invariant(state, sim, before, quick);
};

/** One running game and the ways to act on it. */
export type Sim = {
  /**
   * The seats of the players with phones, in join order, late phones last. A seat stays when the host removes its
   * player: the phone is still there, and its moves must be refused. Players without a phone have no seat.
   */
  seats: Seat[];
  /** Track ids of every card of the game, read right after the start (a new game after "play again" sets them again). */
  cards: ReadonlySet<string>;
  invariants: readonly Invariant[];
  /** Whether the lock-in may open a steal window in this game (the set-up: a game with none reveals at once). */
  stealWindow: boolean;
  /** The kind of the move that runs or ran last (its label before the first `(`): a rule may treat one kind of move apart. */
  lastMove: string;
  /** The stored game, as the server keeps it. */
  game: () => Promise<GameState>;
  /** A GET of the API as a phone (with its token) or the host; returns the body text, the way a screen gets it. */
  read: (apiPath: string, token?: string) => Promise<string>;
  /** A POST to the API (`method` DELETE for the host's removals); with a token it is a phone's request, without one the host's. */
  send: (apiPath: string, body?: object, token?: string, method?: 'POST' | 'DELETE') => Promise<Response>;
  /**
   * Moves the game clock to the next deadline and lets the app's clock timer apply its rule.
   * @returns false when no clock runs (nothing happens).
   */
  clockRunsOut: () => Promise<boolean>;
  /** The time of the game clock (ms since 1970). */
  now: () => number;
  /**
   * Moves the game clock on by `ms` and lets the app's clock timer look at its deadline. It is for time that passes
   * without a clock running out: a paused game, or a part of the time left.
   */
  passTime: (ms: number) => Promise<void>;
  stop: () => Promise<void>;
};

/**
 * The seats of the players who are in the game: a removed player's phone is still a seat, but has no player.
 * @param sim - The game.
 * @param state - The stored game.
 */
export const seatsInGame = (sim: Sim, state: GameState): Seat[] =>
  sim.seats.filter(({ playerId }) => state.players.some(({ id }) => id === playerId));

/**
 * Every card of a game that has started: the deck, the timelines and the card in play.
 * @param state - The stored game.
 * @returns the track ids.
 */
export const cardsOf = ({ table, players }: GameState): Set<string> =>
  new Set(
    [...(table?.deck ?? []), ...players.flatMap(({ timeline }) => timeline), ...(table ? [table.turn.card] : [])].map(
      ({ trackId }) => trackId,
    ),
  );

/**
 * Starts the app over a memory store with fake Spotify and a clock that moves only by `clockRunsOut`, seats the
 * players, logs in, picks the speaker, the editions and the target, and starts the game.
 * @param setup - The game to play.
 * @param decksDir - The folder of `writeTestDecks`.
 * @param invariants - The rules `move` checks after every move.
 * @returns the running game.
 */
export const startSim = async (setup: GameSetup, decksDir: string, invariants: readonly Invariant[]): Promise<Sim> => {
  const store = new KvStore(':memory:');
  let nowMs = START_MS;
  let timer: ClockTimer | undefined;
  const app = createApp({
    store,
    rootDir: path.join(__dirname, '../..'),
    version: 'test',
    pageAssets: () => ({ js: '/x.js', css: [] }),
    music: createFakeMusic(),
    decksDir,
    random: seededRandom(setup.appSeed),
    stealMs: setup.stealWindow ? STEAL_WINDOW_MS : 0,
    clockMs: CLOCK_MS,
    now: () => new Date(nowMs),
    onClockTimer: (clockTimer) => {
      timer = clockTimer;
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

  const send = (
    apiPath: string,
    body: object = {},
    token?: string,
    method: 'POST' | 'DELETE' = 'POST',
  ): Promise<Response> =>
    fetch(`${url}/api${apiPath}`, {
      method,
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Player-Token': token } : {}) },
      body: JSON.stringify(body),
    });
  const read = async (apiPath: string, token?: string): Promise<string> => {
    const res = await fetch(`${url}/api${apiPath}`, { headers: token ? { 'X-Player-Token': token } : {} });
    const body = await res.text();
    if (res.status >= HTTP_BAD_REQUEST) throw new Error(`GET ${apiPath} answered ${res.status} ${body}`);
    return body;
  };
  // A fresh document each time: the app's own document caches, this one reads what is stored
  const game = (): Promise<GameState> => createGameDocument(store).get();
  /** A set-up step must work; otherwise the simulator itself is broken. Returns the body text. */
  const ok = async (res: Promise<Response>): Promise<string> => {
    const done = await res;
    // Read the body in every case: an unread undici body keeps its connection open
    const body = await done.text();
    if (done.status >= HTTP_BAD_REQUEST) throw new Error(`set-up failed: ${done.url} ${done.status} ${body}`);
    return body;
  };

  try {
    const seats: Seat[] = [];
    for (let i = 0; i < setup.players; i += 1) {
      seats.push(JSON.parse(await ok(send('/join', { name: `Gracz ${i + 1}` }))) as Seat);
    }
    // The host adds the players for the TV (no phone), after the phones: the same rules as a join
    for (let i = 0; i < setup.phoneless; i += 1) await ok(send('/host/players', { name: `Stół ${i + 1}` }));
    // The fake login address leads straight to the callback
    const login = await fetch(`${url}/api/host/spotify/login`, { redirect: 'manual' });
    await login.text();
    const callback = new URL(login.headers.get('location') ?? '');
    await ok(fetch(`${url}${callback.pathname}${callback.search}`, { redirect: 'manual' }));
    await ok(send('/host/music/speaker', { deviceId: SPEAKER }));
    await ok(send('/host/decks', { picked: setup.editions }));
    await ok(send('/host/game/target', { target: setup.target }));
    await ok(send('/host/game/start'));

    const clockRunsOut = async (): Promise<boolean> => {
      const at = nextDeadline(await game());
      if (at === null) return false;
      if (!timer) throw new Error('simulator: the game has a deadline but the app armed no clock timer');
      nowMs = Math.max(nowMs, at);
      await timer.sync();
      // The timer fires on a 0 ms timeout and its work is all in memory: it is done before this later timeout
      await new Promise((resolve) => setTimeout(resolve, 0));
      const left = nextDeadline(await game());
      if (left !== null && left <= nowMs)
        throw new Error('the clock timer did not apply the rule of the clock that ran out');
      return true;
    };

    const passTime = async (ms: number): Promise<void> => {
      nowMs += ms;
      await timer?.sync();
      // As in `clockRunsOut`: a timer that fires does it on a 0 ms timeout
      await new Promise((resolve) => setTimeout(resolve, 0));
    };

    const sim: Sim = {
      seats,
      cards: cardsOf(await game()),
      invariants,
      stealWindow: setup.stealWindow,
      lastMove: '',
      game,
      read,
      send,
      clockRunsOut,
      now: () => nowMs,
      passTime,
      stop,
    };
    // The start must hold the rules too (a rule that follows the turns sees the first song)
    await checkInvariants(await game(), sim);
    return sim;
  } catch (error) {
    await stop();
    throw error;
  }
};

/**
 * What a move sent and what the game must answer: `ok` (2xx) or `refused` (4xx, nothing stored). `changes` states what
 * an accepted move must change: it throws when the stored game before and after does not show it. Without it an
 * accepted move that stores nothing would pass.
 */
export type Sent = {
  /** The answer to the request; none for a move that sends nothing (a clock that runs out), then `expect` is `ok`. */
  res?: Response;
  expect: 'ok' | 'refused';
  changes?: (before: GameState, after: GameState) => void;
  /**
   * The kind of move this really was, when the label hides it: a move that sends different routes (a fair step, a
   * play-on) tells which one it sent, so the rules treat it as that kind.
   */
  kind?: string;
};

/**
 * The number of disabled songs, as the host screen reads it.
 * @param sim - The game.
 */
export const disabledCount = async (sim: Sim): Promise<number> =>
  (JSON.parse(await sim.read('/host/songs/disabled-count')) as { count: number }).count;

/** The game as the last move of a sim left it (it saves a read of the stored game: it is the "before" of the next move). */
const lastSeen = new WeakMap<Sim, GameState>();

/**
 * The stored game now. After a move it is the game that move already read, so a loop of moves does not read it twice.
 * @param sim - The running game.
 */
export const latestGame = async (sim: Sim): Promise<GameState> => lastSeen.get(sim) ?? sim.game();

/** The fast-check command of a simulator move. The model is empty: the stored game is the model. */
export type SimCommand = fc.AsyncCommand<object, Sim>;

/** How often a kind of move (the label before its arguments) ran, and how it ended. */
export type MoveCount = { accepted: number; refused: number };

/** What the moves did so far, per kind of move. The test reads it to check that the run covered the moves. */
export const moveCounts = new Map<string, MoveCount>();

/**
 * Counts one move.
 * @param label - The label of the move; its kind is the text before the first `(`.
 * @param outcome - What happened.
 */
const count = (label: string, outcome: keyof MoveCount): void => {
  const kind = label.split('(')[0];
  const counts = moveCounts.get(kind) ?? { accepted: 0, refused: 0 };
  counts[outcome] += 1;
  moveCounts.set(kind, counts);
};

/**
 * A simulator move as a fast-check command. It always runs (any shrunk move list is a valid game): the move reads the
 * stored game and decides what to send and what answer to expect. After it: no 5xx, the expected answer, an unchanged
 * game after a refusal, the change an accepted move promised, and every invariant.
 * @param label - What the failure report shows, e.g. `lockIn(gap=right, answer=wrong)`.
 * @param act - Sends the request (or nothing: null).
 * @param quick - Tells the invariants to skip their costly part (many steps in a row check it at the last one).
 * @returns the command.
 */
export const move = (
  label: string,
  act: (sim: Sim, state: GameState) => Promise<Sent | null>,
  quick = false,
): SimCommand => ({
  check: () => true,
  run: async (_model, sim) => {
    // Only moves change the game, so the game after the last move is the game before this one (one read less)
    const before = lastSeen.get(sim) ?? (await sim.game());
    lastSeen.delete(sim);
    sim.lastMove = label.split('(')[0];
    const sent = await act(sim, before);
    if (sent?.kind) sim.lastMove = sent.kind;
    // The game after the move, read once: reading the stored game is the slowest part of a move
    let after: GameState | undefined;
    const readAfter = async (): Promise<GameState> => (after ??= await sim.game());
    if (sent) {
      const { res, expect, changes } = sent;
      const status = res?.status ?? 200;
      const answer = `${label} answered ${status} ${(await res?.text()) ?? ''}`;
      if (status >= HTTP_SERVER_ERROR) throw new Error(answer);
      const refused = status >= HTTP_BAD_REQUEST;
      if (refused !== (expect === 'refused')) throw new Error(`${answer}, expected: ${expect}`);
      if (refused && !isDeepStrictEqual(await readAfter(), before)) throw new Error(`${answer}, but the game changed`);
      if (!refused && changes) {
        try {
          changes(before, await readAfter());
        } catch (error) {
          throw new Error(`${answer}, but ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      count(label, refused ? 'refused' : 'accepted');
      if (refused) {
        // Proved unchanged above: the rules held for this game after the move before, so they are not run again
        lastSeen.set(sim, before);
        return;
      }
    } else {
      // Nothing was sent: the game is as the last move left it, and it was checked then
      return;
    }
    lastSeen.set(sim, await readAfter());
    await checkInvariants(await readAfter(), sim, before, quick);
  },
  toString: () => label,
});
