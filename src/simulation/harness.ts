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

/** How one game starts. `appSeed` drives the app's random: the deck order and the turn order. */
export type GameSetup = { players: number; target: number; editions: EditionCode[]; appSeed: number };

/** 2-8 players with phones, a target of 5-15 cards; most games get a deck big enough for the whole run. */
export const gameSetupArb: fc.Arbitrary<GameSetup> = fc.record({
  players: fc.integer({ min: 2, max: 8 }),
  target: fc.integer({ min: MIN_TARGET, max: MAX_TARGET }),
  editions: fc.oneof(
    { arbitrary: fc.subarray(BIG_DECKS, { minLength: 1 }), weight: 4 },
    { arbitrary: fc.constant(SMALL_DECKS), weight: 1 },
  ),
  // Not shrunk: another seed deals other cards, so the same moves would play another game
  appSeed: fc.noShrink(fc.integer()),
});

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
        return `${n},Artist ${n},Song ${n},${year},card,https://open.spotify.com/track/T${String(n).padStart(21, '0')}`;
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

/** A rule that must hold after every move. It throws with what is wrong. */
export type Invariant = (state: GameState, sim: Sim) => void;

/** One running game and the ways to act on it. */
export type Sim = {
  /** The players with phones, in join order. */
  seats: Seat[];
  /** Track ids of every card of the game, read right after the start. */
  cards: ReadonlySet<string>;
  invariants: readonly Invariant[];
  /** The stored game, as the server keeps it. */
  game: () => Promise<GameState>;
  /** A POST to the API; with a token it is a phone's request, without one the host's. */
  send: (apiPath: string, body?: object, token?: string) => Promise<Response>;
  /**
   * Moves the game clock to the next deadline and lets the app's clock timer apply its rule.
   * @returns false when no clock runs (nothing happens).
   */
  clockRunsOut: () => Promise<boolean>;
  stop: () => Promise<void>;
};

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
    stealMs: 0,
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

  const send = (apiPath: string, body: object = {}, token?: string): Promise<Response> =>
    fetch(`${url}/api${apiPath}`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Player-Token': token } : {}) },
      body: JSON.stringify(body),
    });
  // A fresh document each time: the app's own document caches, this one reads what is stored
  const game = (): Promise<GameState> => createGameDocument(store).get();
  /** A set-up step must work; otherwise the simulator itself is broken. */
  const ok = async (res: Promise<Response>): Promise<Response> => {
    const done = await res;
    if (done.status >= HTTP_BAD_REQUEST)
      throw new Error(`set-up failed: ${done.url} ${done.status} ${await done.text()}`);
    return done;
  };

  try {
    const seats: Seat[] = [];
    for (let i = 0; i < setup.players; i += 1) {
      seats.push((await (await ok(send('/join', { name: `Gracz ${i + 1}` }))).json()) as Seat);
    }
    // The fake login address leads straight to the callback
    const login = await fetch(`${url}/api/host/spotify/login`, { redirect: 'manual' });
    const callback = new URL(login.headers.get('location') ?? '');
    await ok(fetch(`${url}${callback.pathname}${callback.search}`, { redirect: 'manual' }));
    await ok(send('/host/music/speaker', { deviceId: SPEAKER }));
    await ok(send('/host/decks', { picked: setup.editions }));
    await ok(send('/host/game/target', { target: setup.target }));
    await ok(send('/host/game/start'));
    const { table, players } = await game();
    const cards = [...(table?.deck ?? []), ...players.flatMap(({ timeline }) => timeline)];
    if (table) cards.push(table.turn.card);

    const clockRunsOut = async (): Promise<boolean> => {
      const at = nextDeadline(await game());
      if (at === null || !timer) return false;
      nowMs = Math.max(nowMs, at);
      await timer.sync();
      // The timer fires on a 0 ms timeout and its work is all in memory: it is done before this later timeout
      await new Promise((resolve) => setTimeout(resolve, 0));
      const left = nextDeadline(await game());
      if (left !== null && left <= nowMs)
        throw new Error('the clock timer did not apply the rule of the clock that ran out');
      return true;
    };

    return {
      seats,
      cards: new Set(cards.map(({ trackId }) => trackId)),
      invariants,
      game,
      send,
      clockRunsOut,
      stop,
    };
  } catch (error) {
    await stop();
    throw error;
  }
};

/** What a move sent and what the game must answer: `ok` (2xx) or `refused` (4xx, nothing stored). */
export type Sent = { res: Response; expect: 'ok' | 'refused' };

/** The fast-check command of a simulator move. The model is empty: the stored game is the model. */
export type SimCommand = fc.AsyncCommand<object, Sim>;

/**
 * A simulator move as a fast-check command. It always runs (any shrunk move list is a valid game): the move reads the
 * stored game and decides what to send and what answer to expect. After it: no 5xx, the expected answer, an unchanged
 * game after a refusal, and every invariant.
 * @param label - What the failure report shows, e.g. `lockIn(gap=right, answer=wrong)`.
 * @param act - Sends the request (or nothing: null).
 * @returns the command.
 */
export const move = (label: string, act: (sim: Sim, state: GameState) => Promise<Sent | null>): SimCommand => ({
  check: () => true,
  run: async (_model, sim) => {
    const before = await sim.game();
    const sent = await act(sim, before);
    if (sent) {
      const { res, expect } = sent;
      const body = await res.text();
      const answer = `${label} answered ${res.status} ${body}`;
      if (res.status >= HTTP_SERVER_ERROR) throw new Error(answer);
      const refused = res.status >= HTTP_BAD_REQUEST;
      if (refused !== (expect === 'refused')) throw new Error(`${answer}, expected: ${expect}`);
      if (refused && !isDeepStrictEqual(await sim.game(), before)) throw new Error(`${answer}, but the game changed`);
    }
    const after = await sim.game();
    sim.invariants.forEach((invariant) => invariant(after, sim));
  },
  toString: () => label,
});
