import type { Server } from 'http';
import { constants } from 'http2';
import type { AddressInfo } from 'net';
import path from 'path';

import type { CollectionCode, CollectionPickStatus } from '../../shared/collections';
import { PLAYER_KEY_HEADER, type JoinedPlayer, type PlayerView, type TvView } from '../../shared/game';
import { createApp, stopApp, whenDeckIdle, type AppOptions } from '../app';
import { KvStore } from '../core';
import { nextDeadline } from '../game/clock';
import type { ClockTimer } from '../game/clockTimer';
import { createGameDocument } from '../game/gameStore';
import type { GameState } from '../game/state';
import { createFakeMusicBrainz } from './fakeMusicBrainz';

const SPEAKER = 'sonos-salon';
const LOGIN_DONE_PAGE = '/admin';
const FIXTURE_COLLECTIONS: CollectionCode[] = ['fx-oldies', 'fx-mixed', 'fx-sunny'];

type Sender = Pick<JoinedPlayer, 'playerKey'>;

type Guests = {
  /** Names of the players who join with a phone. */
  players: string[];
  /** Names of the Phoneless players the host adds after them. */
  phoneless?: string[];
  /** Default: all fixture Collections. */
  collections?: CollectionCode[];
};

export type TestPartyOptions = Partial<Omit<AppOptions, 'store'>> & { store?: KvStore };

export type TestParty = {
  url: string;
  store: KvStore;
  /** POST. With a sender it is a request of that phone, without one of the host. */
  send: (route: string, body?: unknown, sender?: Sender) => Promise<Response>;
  /** PUT of the host. */
  put: (route: string, body: unknown) => Promise<Response>;
  /** DELETE, with the same rule for the sender as `send`. */
  remove: (route: string, sender?: Sender) => Promise<Response>;
  /** Throws when the join is refused. To test a refusal, `send` the join. */
  join: (name: string) => Promise<JoinedPlayer>;
  /** Throws when the login fails. To test a failed login, request its routes. */
  loginToSpotify: () => Promise<void>;
  /** Chooses exactly these Collections, with one request for each change. Throws when one is refused. */
  chooseCollections: (codes: CollectionCode[]) => Promise<CollectionPickStatus>;
  /** Fills the Lobby up to the click on start: players, Spotify login, speaker, Collections. Returns `players` in the given order. */
  readyToStart: (guests: Guests) => Promise<JoinedPlayer[]>;
  /** Starts the Intro and ends it at once. Gives the first refused answer. */
  start: () => Promise<Response>;
  /** `readyToStart`, then starts the game. */
  startGame: (guests: Guests) => Promise<JoinedPlayer[]>;
  /** The stored game, with the secrets that no view shows. */
  game: () => Promise<GameState>;
  tvView: () => Promise<TvView>;
  phoneView: (player: Sender) => Promise<PlayerView>;
  /**
   * Moves the clock of the app, in ms. When a deadline runs out on the way, resolves after the app saved its end: that
   * end happens at the new time. A deadline in a Pause does not run out.
   */
  passTime: (ms: number) => Promise<void>;
  /** Moves the clock to the end of the Steal window or the Clock, whichever is first. Throws when neither runs. */
  endDeadline: () => Promise<void>;
  /** Resolves when the look-ahead of a Collection with only Spotify links has nothing left to load. */
  whenDeckIdle: () => Promise<void>;
  stop: () => Promise<void>;
};

/** The `now` of a party where only `passTime` and `endDeadline` move the clock. */
export const stoppedClock = (): Date => new Date('2026-01-01T20:00:00Z');

export const nextEventLoopTurn = (): Promise<unknown> => new Promise((resolve) => setImmediate(resolve));

const keyHeader = (sender?: Sender): Record<string, string> =>
  sender ? { [PLAYER_KEY_HEADER]: sender.playerKey } : {};

const accepted = async (request: Promise<Response>): Promise<Response> => {
  const res = await request;

  if (res.status >= constants.HTTP_STATUS_BAD_REQUEST) {
    throw new Error(`test party set-up failed: ${res.url} ${res.status} ${await res.text()}`);
  }

  return res;
};

export const errorOf = async (res: Response): Promise<{ status: number; error: string }> => ({
  status: res.status,
  error: ((await res.json()) as { error: string }).error,
});

/**
 * Starts the whole app with an empty Lobby, a store in memory and the fixture Collections. `random` always gives 0.
 * `options` replace these defaults. A `now` that always gives the same time stops the clock: then only `passTime` and
 * `endDeadline` move it. The caller must `stop` the party, and close a `store` it gave: that store can start
 * the next party, as after a server restart.
 */
export const startTestParty = async (options: TestPartyOptions = {}): Promise<TestParty> => {
  const { store = new KvStore(':memory:'), now = () => new Date() } = options;
  let passedMs = 0;
  let clockTimer: ClockTimer | undefined;
  let isStopped = false;
  const nowMs = (): number => now().getTime() + passedMs;
  const app = createApp({
    rootDir: path.join(__dirname, '../..'),
    version: 'test',
    pageAssets: () => ({ js: '/x.js', css: [] }),
    collectionsDir: path.join(__dirname, '../collections/fixtures'),
    musicBrainz: createFakeMusicBrainz(),
    random: () => 0,
    ...options,
    store,
    now: () => new Date(nowMs()),
    onClockTimer: (created) => {
      clockTimer = created;
      options.onClockTimer?.(created);
    },
  });
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const sendAs = (
    method: 'POST' | 'PUT',
    route: string,
    { body, sender }: { body: unknown; sender?: Sender },
  ): Promise<Response> =>
    fetch(`${url}${route}`, {
      method,
      redirect: 'manual',
      headers: { ...keyHeader(sender), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const send: TestParty['send'] = (route, body = {}, sender) => sendAs('POST', route, { body, sender });

  const join: TestParty['join'] = async (name) =>
    (await (await accepted(send('/api/join', { name }))).json()) as JoinedPlayer;

  const loginToSpotify = async (): Promise<void> => {
    const toSpotify = await accepted(fetch(`${url}/api/host/spotify/login`, { redirect: 'manual' }));
    const callback = new URL(toSpotify.headers.get('location')!);
    const backToTv = await accepted(fetch(`${url}${callback.pathname}${callback.search}`, { redirect: 'manual' }));
    const page = backToTv.headers.get('location');

    if (page !== LOGIN_DONE_PAGE) {
      throw new Error(`test party set-up failed: the Spotify login ended at ${page}`);
    }
  };

  const chooseCollections: TestParty['chooseCollections'] = async (codes) => {
    const read = async (answer: Promise<Response>) => (await (await accepted(answer)).json()) as CollectionPickStatus;
    let status = await read(fetch(`${url}/api/host/collections`));
    const toDrop = status.picked.filter((code) => !codes.includes(code));
    const toAdd = codes.filter((code) => !status.picked.includes(code));

    for (const code of [...toDrop, ...toAdd]) {
      status = await read(send('/api/host/collections', { code, isChosen: toAdd.includes(code) }));
    }

    return status;
  };

  const readyToStart: TestParty['readyToStart'] = async ({
    players,
    phoneless = [],
    collections = FIXTURE_COLLECTIONS,
  }) => {
    const joinedPlayers: JoinedPlayer[] = [];

    for (const name of players) {
      joinedPlayers.push(await join(name));
    }

    for (const name of phoneless) {
      await accepted(send('/api/host/players', { name }));
    }

    await loginToSpotify();
    await accepted(send('/api/host/music/speaker', { deviceId: SPEAKER }));
    await chooseCollections(collections);

    return joinedPlayers;
  };

  const game: TestParty['game'] = () => createGameDocument(store).get();

  const start: TestParty['start'] = async () => {
    const intro = await send('/api/host/game/start-intro');
    const state = await game();

    return intro.ok && state.phase === 'lobby' ? send('/api/host/game/start', { introId: state.introId }) : intro;
  };

  const passTime: TestParty['passTime'] = async (ms) => {
    passedMs += ms;
    await clockTimer?.sync();

    const hasDueDeadline = async (): Promise<boolean> => {
      const endsAt = nextDeadline(await game());

      return endsAt !== null && endsAt <= nowMs();
    };

    while (!isStopped && (await hasDueDeadline())) {
      await nextEventLoopTurn();
    }
  };

  return {
    url,
    store,
    send,
    put: (route, body) => sendAs('PUT', route, { body }),
    remove: (route, sender) => fetch(`${url}${route}`, { method: 'DELETE', headers: keyHeader(sender) }),
    join,
    loginToSpotify,
    chooseCollections,
    readyToStart,
    start,
    startGame: async (guests) => {
      const joinedPlayers = await readyToStart(guests);
      await accepted(start());

      return joinedPlayers;
    },
    game,
    tvView: async () => {
      const abort = new AbortController();
      const res = await fetch(`${url}/api/host/events`, { signal: abort.signal });
      const reader = res.body!.getReader();
      let text = '';

      while (!text.includes('event: view')) {
        text += new TextDecoder().decode((await reader.read()).value);
      }

      abort.abort();

      return JSON.parse(/event: view\ndata: (.*)\n\n/.exec(text)![1]) as TvView;
    },
    phoneView: async (player) =>
      (await (await fetch(`${url}/api/player/view`, { headers: keyHeader(player) })).json()) as PlayerView,
    passTime,
    endDeadline: async () => {
      const endsAt = nextDeadline(await game());

      if (endsAt === null) {
        throw new Error('the test party has no running deadline to end');
      }

      await passTime(Math.max(0, endsAt - nowMs()));
    },
    whenDeckIdle: () => whenDeckIdle(app),
    stop: async () => {
      isStopped = true;
      stopApp(app);
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));

      if (!options.store) {
        store.close();
      }
    },
  };
};
