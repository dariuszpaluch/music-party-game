import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

import type { Song } from '../../shared/collections';
import type { YearEntry, YearsMap } from '../../shared/years';
import { createApp, stopApp } from '../app';
import { KvStore } from '../core';
import { createChangeGame, createGameDocument, type GameDocument } from '../game/gameStore';
import { newGame, type Card, type GameState } from '../game/state';
import { newTurn } from '../game/turn';
import { createFakeMusic, fakeTrack } from '../music/fakeMusic';
import { MusicError, type SpotifyTrack } from '../music/musicPlayer';
import { createHub } from '../realtime/hub';
import { LINK_ONLY_IDS, startLinkOnlyApp } from '../testing/linkOnlyApp';
import { createFakeMusicBrainz } from '../years/fakeMusicBrainz';
import { createYears, forgetSpotifyYears } from '../years/yearRoutes';
import { shuffle } from './buildDeck';
import { createDeckLoader, LOOK_AHEAD } from './deckLoader';

const linkOnly = (spotifyId: string): Song => ({
  spotifyId,
  title: '',
  artist: '',
  year: undefined,
  collections: ['x'],
});
const full = (spotifyId: string, year: number): Song => ({
  spotifyId,
  title: `Title ${spotifyId}`,
  artist: `Artist ${spotifyId}`,
  year,
  collections: ['x'],
});
const spotify = (spotifyId: string): SpotifyTrack => ({
  title: `Song ${spotifyId}`,
  artist: `Band ${spotifyId}`,
  year: 1990,
});
const playing = (deck: Card[], upcoming: string[]): GameState => ({
  ...newGame(),
  phase: 'playing',
  table: {
    paused: false,
    turnSkip: [],
    collections: ['x'],
    deck,
    upcoming,
    droppedCards: [],
    order: [],
    turnIndex: 0,
    round: 1,
    target: 10,
    turn: newTurn('p1', { spotifyId: 'TURN', title: 't', artist: 'a', year: 2000 }),
    tieBreak: null,
    lastTrade: null,
  },
});

describe('deck loader', () => {
  let store: KvStore;
  let game: GameDocument;
  let asked: string[];
  let failing: Set<string>;
  let outage: Map<string, number>;
  let deck: Song[];
  let deckReads: number;
  let musicBrainz: ReturnType<typeof createFakeMusicBrainz>;

  const setUp = (lookupWaitMs = 1_000) => {
    const years = createYears({ store, dir: '/nonexistent', client: musicBrainz, edits: async () => ({}) });
    const loader = createDeckLoader({
      game,
      saveChange: createChangeGame(game, createHub()),
      cards: async () => {
        deckReads += 1;

        return deck;
      },
      songData: async (spotifyId) => {
        asked.push(spotifyId);
        const left = outage.get(spotifyId) ?? 0;

        if (left) {
          outage.set(spotifyId, left - 1);

          throw new MusicError('failed');
        }

        return failing.has(spotifyId) ? null : spotify(spotifyId);
      },
      musicBrainz,
      years,
      lookupWaitMs,
    });

    return { loader, years };
  };

  beforeEach(() => {
    store = new KvStore(':memory:');
    game = createGameDocument(store);
    asked = [];
    failing = new Set();
    outage = new Map();
    deck = [];
    deckReads = 0;
    musicBrainz = createFakeMusicBrainz();
  });
  afterEach(() => store.close());

  it('deals a deck of complete cards as it is, with no Spotify call', async () => {
    const { loader } = setUp();
    const cards = [full('A', 1970), full('B', 1980), full('C', 1990)];
    expect(await loader.prepare(cards, 2)).toEqual({
      dealt: [
        { spotifyId: 'A', title: 'Title A', artist: 'Artist A', year: 1970 },
        { spotifyId: 'B', title: 'Title B', artist: 'Artist B', year: 1980 },
        { spotifyId: 'C', title: 'Title C', artist: 'Artist C', year: 1990 },
      ],
      upcoming: [],
    });
    expect(asked).toEqual([]);
  });

  it('gets the data of one start card per player, the first turn card and 2 cards ahead, in the deck order', async () => {
    const { loader } = setUp();
    const cards = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map(linkOnly);
    const { dealt, upcoming } = await loader.prepare(cards, 2);
    expect(dealt.map(({ spotifyId }) => spotifyId)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(upcoming).toEqual(['F', 'G']);
    expect(asked).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(dealt[0]).toEqual({ spotifyId: 'A', title: 'Song A', artist: 'Band A', year: 1990, spotify: true });
    expect(loader.progress()).toBeNull();
  });

  it('drops a card whose fetch fails, and the next card takes its place', async () => {
    const { loader } = setUp();
    failing.add('B');
    const { dealt, upcoming } = await loader.prepare(['A', 'B', 'C', 'D', 'E', 'F'].map(linkOnly), 2);
    expect(dealt.map(({ spotifyId }) => spotifyId)).toEqual(['A', 'C', 'D', 'E', 'F']);
    expect(upcoming).toEqual([]);
  });

  it('clears the progress and lets the next start through when a fetch throws', async () => {
    const years = createYears({ store, dir: '/nonexistent', client: musicBrainz, edits: async () => ({}) });
    const loader = createDeckLoader({
      game,
      saveChange: createChangeGame(game, createHub()),
      cards: async () => deck,
      songData: async () => {
        throw new Error('boom');
      },
      musicBrainz,
      years,
    });
    await expect(loader.prepare([linkOnly('A')], 1)).rejects.toThrow('boom');
    expect(loader.progress()).toBeNull();
  });

  it('keeps the text and year of the file and asks Spotify only for what is missing', async () => {
    const { loader } = setUp();
    const partial: Song = { spotifyId: 'A', title: 'My title', artist: '', year: 1975, collections: ['x'] };
    const { dealt } = await loader.prepare([partial, full('B', 1980)], 1);
    expect(dealt).toEqual([
      { spotifyId: 'A', title: 'My title', artist: 'Band A', year: 1975, spotify: true },
      { spotifyId: 'B', title: 'Title B', artist: 'Artist B', year: 1980 },
    ]);
    expect(musicBrainz.asked).toEqual([]);
  });

  it('looks the original year up in MusicBrainz and saves the verdict without the Spotify year', async () => {
    musicBrainz = createFakeMusicBrainz({
      'Song A|Band A': [
        { title: 'Song A', artist: 'Band A', score: 100, year: 1971 },
        { title: 'Song A', artist: 'Band A', score: 100, year: 1971 },
      ],
    });
    const { loader, years } = setUp();
    const { dealt } = await loader.prepare([linkOnly('A'), linkOnly('B')], 1);
    expect(dealt.map(({ year }) => year)).toEqual([1971, 1990]);
    expect(await years.map()).toEqual({
      A: { status: 'ok', year: 1971, originalYear: 1971 },
      B: { status: 'unsure', year: 1990, reason: 'no-match' },
    });
  });

  it('keeps the Spotify year, marked unsure, when MusicBrainz answers too late', async () => {
    musicBrainz = createFakeMusicBrainz({}, 200);
    const { loader, years } = setUp(10);
    const { dealt } = await loader.prepare([linkOnly('A'), linkOnly('B')], 1);
    expect(dealt.map(({ year }) => year)).toEqual([1990, 1990]);
    expect((await years.map()).A).toEqual({ status: 'unsure', year: 1990, reason: 'lookup-failed' });
  });

  it('refills the deck to 2 cards ahead after a draw, from the queue, in order', async () => {
    const { loader } = setUp();
    deck = ['A', 'B', 'C', 'D'].map(linkOnly);
    await game.set(playing([{ spotifyId: 'Z', title: 'z', artist: 'z', year: 1 }], ['A', 'B', 'C', 'D']));
    await loader.refill();
    const table = (await game.get()).table!;
    expect(table.deck.map(({ spotifyId }) => spotifyId)).toEqual(['Z', 'A']);
    expect(table.upcoming).toEqual(['B', 'C', 'D']);
    expect(LOOK_AHEAD).toBe(2);
  });

  it('drops a queued card that left the deck (switched off) or whose fetch fails', async () => {
    const { loader } = setUp();
    deck = ['B', 'C'].map(linkOnly);
    failing.add('B');
    await game.set(playing([], ['A', 'B', 'C']));
    await loader.refill();
    const table = (await game.get()).table!;
    expect(table.deck.map(({ spotifyId }) => spotifyId)).toEqual(['C']);
    expect(table.upcoming).toEqual([]);
  });

  it('reads the collection files once for a fill, not once per card', async () => {
    const { loader } = setUp();
    deck = ['A', 'B', 'C'].map(linkOnly);
    await game.set(playing([], ['A', 'B', 'C']));
    await loader.refill();
    expect((await game.get()).table!.deck).toHaveLength(LOOK_AHEAD);
    expect(deckReads).toBe(1);
  });

  it('makes a change wait when the deck is empty and a card is still loading, so the game does not end early', async () => {
    const { loader } = setUp();
    deck = ['A', 'B'].map(linkOnly);
    await game.set(playing([], ['A', 'B']));
    const background = loader.refill();
    await loader.ready();
    expect((await game.get()).table!.deck.length).toBeGreaterThanOrEqual(1);
    await background;
  });

  describe('when Spotify fails (not "cannot play")', () => {
    const forever = Infinity;

    it('keeps the card and tries it again: one failed request does not drop it', async () => {
      const { loader } = setUp();
      deck = ['A', 'B'].map(linkOnly);
      outage.set('A', 1);
      await game.set(playing([], ['A', 'B']));
      await loader.refill();
      const table = (await game.get()).table!;
      expect(table.deck.map(({ spotifyId }) => spotifyId)).toEqual(['A', 'B']);
      expect(asked).toEqual(['A', 'A', 'B']);
    });

    it('stops the fill after 2 failures in a row and leaves the whole queue in place', async () => {
      const { loader } = setUp();
      deck = ['A', 'B', 'C'].map(linkOnly);
      outage.set('A', forever);
      await game.set(playing([], ['A', 'B', 'C']));
      await loader.refill();
      expect(asked).toEqual(['A', 'A']);
      expect((await game.get()).table!.upcoming).toEqual(['A', 'B', 'C']);
      outage.delete('A');
      await loader.refill();
      expect((await game.get()).table!.deck.map(({ spotifyId }) => spotifyId)).toEqual(['A', 'B']);
    });

    it('refuses a change with "spotify-failed" when the deck is empty and the fill stopped, without a walk through the queue', async () => {
      const { loader } = setUp();
      deck = ['A', 'B', 'C', 'D'].map(linkOnly);

      for (const id of ['A', 'B', 'C', 'D']) {
        outage.set(id, forever);
      }

      await game.set(playing([], ['A', 'B', 'C', 'D']));
      await expect(loader.ready()).rejects.toMatchObject({ message: 'spotify-failed' });
      expect(asked).toHaveLength(2);
      expect((await game.get()).table!.upcoming).toEqual(['A', 'B', 'C', 'D']);
    });

    it('lets a change through when the deck has a card, even if a refill would fail', async () => {
      const { loader } = setUp();
      deck = ['A'].map(linkOnly);
      outage.set('A', forever);
      await game.set(playing([{ spotifyId: 'Z', title: 'z', artist: 'z', year: 1 }], ['A']));
      await loader.ready();
      expect(asked).toEqual([]);
    });

    it('refuses the start with "spotify-failed" and clears the progress', async () => {
      const { loader } = setUp();
      outage.set('C', forever);
      await expect(loader.prepare(['A', 'B', 'C', 'D', 'E', 'F'].map(linkOnly), 2)).rejects.toMatchObject({
        message: 'spotify-failed',
      });
      expect(asked).toEqual(['A', 'B', 'C', 'C']);
      expect(loader.progress()).toBeNull();
    });

    it('survives a single failed request at the start', async () => {
      const { loader } = setUp();
      outage.set('B', 1);
      const { dealt } = await loader.prepare(['A', 'B', 'C', 'D', 'E'].map(linkOnly), 2);
      expect(dealt.map(({ spotifyId }) => spotifyId)).toEqual(['A', 'B', 'C', 'D', 'E']);
    });
  });

  it('does not wait when the queue is empty or the game does not run', async () => {
    const { loader } = setUp();
    await loader.ready();
    await game.set(playing([], []));
    await loader.ready();
    expect(asked).toEqual([]);
  });
});

describe('forgetSpotifyYears', () => {
  it('drops the unsure years of songs without a year in the file (their year is the Spotify one) and keeps the rest', () => {
    const map: YearsMap = {
      SPOTIFY_UNSURE: { status: 'unsure', year: 1990, reason: 'no-match' },
      SPOTIFY_CONFLICT: { status: 'unsure', year: 1990, originalYear: 1970, reason: 'later-than-collection' },
      MB_OK: { status: 'ok', year: 1971, originalYear: 1971 },
      HAND_FIX: { status: 'fixed', year: 1975 },
      CSV_UNSURE: { collectionYear: 1984, status: 'unsure', year: 1984, reason: 'no-match' },
    };
    expect(forgetSpotifyYears(map)).toEqual({
      MB_OK: { status: 'ok', year: 1971, originalYear: 1971 },
      HAND_FIX: { status: 'fixed', year: 1975 },
      CSV_UNSURE: { collectionYear: 1984, status: 'unsure', year: 1984, reason: 'no-match' },
    });
  });
});

describe('a game with a deck of Spotify links only (routes)', () => {
  const IDS = ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08'];
  let store: KvStore;
  let app: ReturnType<typeof createApp>;
  let server: Server;
  let url: string;
  let dir: string;
  let release: () => void;

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'link-only-'));
    writeFileSync(
      path.join(dir, 'links.csv'),
      `spotify\n${IDS.map((id) => `https://open.spotify.com/track/${id}`).join('\n')}\n`,
    );
    store = new KvStore(':memory:');
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    app = createApp({
      store,
      rootDir: path.join(__dirname, '../..'),
      version: 'test',
      pageAssets: () => ({ js: '/x.js', css: [] }),
      music: createFakeMusic({ trackGate: () => gate }),
      collectionsDir: dir,
      random: () => 0,
      stealMs: 0,
    });
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    stopApp(app);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
    rmSync(dir, { recursive: true });
  });

  const post = (route: string, body: unknown = {}, headers: Record<string, string> = {}) =>
    fetch(`${url}/api${route}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const loading = async () =>
    ((await (await fetch(`${url}/api/host/game/loading`)).json()) as { progress: unknown }).progress;
  const stored = () => createGameDocument(store).get();

  const untilDeckHas = async (cards: number): Promise<void> => {
    for (let i = 0; i < 100 && (await stored()).table!.deck.length < cards; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };

  it('loads the start cards behind a loading screen, keeps 2 ready, and forgets the Spotify years after the game', async () => {
    await post('/join', { name: 'Kasia' });
    await post('/join', { name: 'Ola' });
    const login = await fetch(`${url}/api/host/spotify/login`, { redirect: 'manual' });
    const callback = new URL(login.headers.get('location')!);
    await fetch(`${url}${callback.pathname}${callback.search}`, { redirect: 'manual' });
    await post('/host/music/speaker', { deviceId: 'sonos-salon' });

    const started = post('/host/game/start');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await loading()).toEqual({ done: 0, total: 5 });
    expect((await post('/host/game/start')).status).toBe(400);
    release();
    expect((await started).status).toBe(204);
    expect(await loading()).toBeNull();

    const { players, table } = await stored();
    const shuffled = shuffle(IDS, () => 0);
    const dealt = [...players.flatMap(({ timeline }) => timeline), table!.turn.card, ...table!.deck];
    expect(dealt.map(({ spotifyId }) => spotifyId).sort()).toEqual(shuffled.slice(0, 5).sort());
    expect(
      dealt.every(({ spotifyId, spotify, ...data }) => JSON.stringify(data) === JSON.stringify(fakeTrack(spotifyId))),
    ).toBe(true);
    expect(table!.deck).toHaveLength(2);
    expect(table!.upcoming).toEqual(shuffled.slice(5));

    const token = (await stored()).players.find((p) => p.id === table!.turn.playerId)!.playerKey;
    expect((await post('/player/skip', {}, { 'X-Player-Key': token })).status).toBe(204);
    await untilDeckHas(2);
    expect((await stored()).table!.deck.map(({ spotifyId }) => spotifyId)).toEqual([
      table!.deck[1].spotifyId,
      shuffled[5],
    ]);

    const years = async () => (await store.get<{ data: Record<string, YearEntry> }>('years'))?.value.data;
    expect((await years())?.[shuffled[0]]).toMatchObject({ status: 'unsure', reason: 'no-match' });
    expect((await post('/host/game/end-game')).status).toBe(204);
    expect(await years()).toEqual({});
    expect((await stored()).table).toBeNull();
  });
});

describe('a server start with a finished game', () => {
  it('leaves the end screen like "Zakończ grę" does, and forgets the Spotify years', async () => {
    const store = new KvStore(':memory:');
    await createGameDocument(store).set({ ...playing([], []), phase: 'ended', result: [] });
    await store.put('years', { dataVersion: 1, data: { L01: { status: 'unsure', year: 1990, reason: 'no-match' } } });
    const app = await startLinkOnlyApp({ store });
    const years = async () => (await store.get<{ data: YearsMap }>('years'))?.value.data;

    for (let i = 0; i < 100 && (await years())?.L01; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(await years()).toEqual({});
    expect(await app.stored()).toMatchObject({ phase: 'lobby', table: null });
    await app.stop();
  });
});

describe('a server start with a running game while Spotify is down', () => {
  it('starts the clock of the turn although the deck is empty and its next card cannot load', async () => {
    const store = new KvStore(':memory:');
    await createGameDocument(store).set(playing([], ['L01']));
    const music = createFakeMusic();

    music.track = async () => {
      throw new MusicError('failed');
    };

    const app = await startLinkOnlyApp({ store, music });

    for (let i = 0; i < 100 && !(await app.stored()).table!.turn.clock; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect((await app.stored()).table!.turn.clock).toMatchObject({ name: 'selection' });
    await app.stop();
  });
});

describe('the store file after a link-only game', () => {
  it('holds no Spotify song data once the game is over', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'store-file-'));
    const file = path.join(dir, 'store.sqlite');
    const app = await startLinkOnlyApp({ store: new KvStore(file) });
    await app.readyToStart();
    await app.post('/host/game/start');
    const { players, table } = await app.stored();
    const token = players.find((player) => player.id === table!.turn.playerId)!.playerKey;
    await app.post('/player/skip', {}, { 'X-Player-Key': token });
    await app.post('/host/game/end-game');
    await app.stop();
    const stored = readFileSync(file).toString('latin1');

    for (const id of LINK_ONLY_IDS) {
      expect(stored).not.toContain(fakeTrack(id).title);
    }

    rmSync(dir, { recursive: true });
  });
});

describe('the cover cache of a link-only game', () => {
  it('is cleared at the start, with End game (on the end screen or in a game), and at the server start', async () => {
    const clear = jest.fn();
    const app = await startLinkOnlyApp({ covers: Object.assign(async () => null, { clear }) });
    await app.readyToStart();
    await app.post('/host/game/start');
    const afterStart = clear.mock.calls.length;
    expect(afterStart).toBeGreaterThan(0);
    await app.post('/host/game/end-game');
    expect(clear.mock.calls.length).toBeGreaterThan(afterStart);
    await app.stop();
  });
});

describe('"Start gry" while Spotify is down', () => {
  let app: Awaited<ReturnType<typeof startLinkOnlyApp>>;
  let down: boolean;

  beforeEach(async () => {
    down = true;
    const music = createFakeMusic();
    const songData = music.track;

    music.track = async (spotifyId) => {
      if (down) {
        throw new MusicError('failed');
      }

      return songData(spotifyId);
    };

    app = await startLinkOnlyApp({ music });
    await app.readyToStart();
  });
  afterEach(() => app.stop());

  it('refuses with spotify-failed, stays in the lobby and lets the host try again', async () => {
    const res = await app.post('/host/game/start');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'spotify-failed' });
    expect(await (await fetch(`${app.url}/api/host/game/loading`)).json()).toEqual({ progress: null });
    expect((await app.stored()).phase).toBe('lobby');
    down = false;
    expect((await app.post('/host/game/start')).status).toBe(204);
  });

  it('keeps the game going without a wait when the deck runs dry mid-game, and ends it at once on request', async () => {
    down = false;
    expect((await app.post('/host/game/start')).status).toBe(204);
    const { players, table } = await app.stored();
    const token = players.find((p) => p.id === table!.turn.playerId)!.playerKey;
    down = true;

    for (let i = 0; i < 3; i += 1) {
      await app.post('/player/skip', {}, { 'X-Player-Key': token });
    }

    const started = Date.now();
    expect((await app.post('/host/game/end-game')).status).toBe(204);
    expect(Date.now() - started).toBeLessThan(1_000);
    expect((await app.stored()).phase).toBe('lobby');
  });
});

describe('"Start gry" with a deck of Spotify links only', () => {
  let app: Awaited<ReturnType<typeof startLinkOnlyApp>>;
  let release: () => void;
  let asked: string[];

  beforeEach(async () => {
    asked = [];
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const music = createFakeMusic({ trackGate: () => gate });
    const songData = music.track;

    music.track = (spotifyId) => {
      asked.push(spotifyId);

      return songData(spotifyId);
    };

    app = await startLinkOnlyApp({ music });
    await app.readyToStart();
  });
  afterEach(() => app.stop());

  const loadingStarted = async (): Promise<void> => {
    for (let i = 0; i < 100 && !asked.length; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };

  it('does not fetch twice when "Start gry" is clicked twice at once', async () => {
    const both = Promise.all([app.post('/host/game/start'), app.post('/host/game/start')]);
    await loadingStarted();
    release();
    expect((await both).map(({ status }) => status).sort()).toEqual([204, 400]);
    expect(new Set(asked).size).toBe(asked.length);
    expect(asked).toHaveLength(5);
  });

  it('gets more cards when players join during the loading screen, so the deck still covers them', async () => {
    const started = app.post('/host/game/start');
    await loadingStarted();

    for (const name of ['Ewa', 'Jan', 'Adam', 'Zofia']) {
      await app.post('/join', { name });
    }

    release();
    expect((await started).status).toBe(204);
    const { phase, players, table } = await app.stored();
    expect(phase).toBe('playing');
    expect(players).toHaveLength(6);
    expect(players.every(({ timeline }) => timeline.length === 1)).toBe(true);
    expect(table!.turn.card.spotifyId).toBeTruthy();
  });
});
