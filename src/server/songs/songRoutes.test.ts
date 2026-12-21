import type { Server } from 'http';
import type { AddressInfo } from 'net';
import path from 'path';

import type { CollectionPickStatus } from '../../shared/collections';
import type { SongsPage } from '../../shared/songs';
import type { YearsMap } from '../../shared/years';
import { createApp, stopApp } from '../app';
import { KvStore } from '../core';
import { checkAnswer } from '../game/answer';
import { createGameDocument } from '../game/gameStore';
import { newGame, type Card, type GameState } from '../game/state';
import { newTurn } from '../game/turn';
import { createFakeMusic, type FakeMusic } from '../music/fakeMusic';
import { startLinkOnlyApp } from '../testing/linkOnlyApp';
import { listedRow } from './songRoutes';

const HOST: Record<string, string> = {};
const FIXTURES = path.join(__dirname, '../collections/fixtures');

describe('listedRow', () => {
  const card = (spotifyId: string, title = `Song ${spotifyId}`): Card => ({
    spotifyId,
    title,
    artist: 'Band',
    year: 1980,
  });
  const linkOnly = (spotifyId: string) => ({ spotifyId, title: '', artist: '', year: undefined });
  const game = (step: 'placing' | 'revealed'): GameState => ({
    ...newGame(),
    phase: 'playing',
    players: [
      {
        id: 'p',
        name: 'P',
        color: '#000000',
        avatar: 'avatar-1',
        playerKey: 't',
        joinedAt: '',
        phone: true,
        tokens: 2,
        timeline: [card('START')],
        stats: { steals: 0, right: 0 },
      },
    ],
    table: {
      paused: false,
      turnSkip: [],
      collections: [],
      deck: [card('NEXT')],
      upcoming: ['LATER'],
      droppedCards: [card('GONE')],
      order: ['p'],
      turnIndex: 0,
      round: 1,
      target: 10,
      turn: { ...newTurn('p', card('TURN')), step },
      tieBreak: null,
      lastTrade: null,
    },
  });

  it('lists a song with only a link once a screen has shown it, with the text and year of the game', () => {
    expect(listedRow(linkOnly('START'), game('placing'))).toEqual({
      spotifyId: 'START',
      title: 'Song START',
      artist: 'Band',
      year: 1980,
    });
    expect(listedRow(linkOnly('TURN'), game('revealed'))?.title).toBe('Song TURN');
  });

  it('does not list a song with only a link before it was played, nor in the lobby', () => {
    expect(listedRow(linkOnly('NEXT'), game('placing'))).toBeUndefined();
    expect(listedRow(linkOnly('LATER'), game('placing'))).toBeUndefined();
    expect(listedRow(linkOnly('GONE'), game('placing'))).toBeUndefined();
    expect(listedRow(linkOnly('START'), newGame())).toBeUndefined();
  });

  it('never lists the song of the turn before its reveal, also from a full collection file', () => {
    expect(listedRow(linkOnly('TURN'), game('placing'))).toBeUndefined();
    expect(listedRow(card('TURN'), game('placing'))).toBeUndefined();
    expect(listedRow(card('TURN'), game('revealed'))).toEqual(card('TURN'));
    expect(listedRow(card('NEXT'), game('placing'))).toEqual(card('NEXT'));
  });
});

describe('song list routes (host)', () => {
  let store: KvStore;
  let app: ReturnType<typeof createApp>;
  let server: Server;
  let url: string;
  let music: FakeMusic;

  beforeEach(async () => {
    store = new KvStore(':memory:');
    music = createFakeMusic();
    app = createApp({
      store,
      rootDir: path.join(__dirname, '../..'),
      version: 'test',
      pageAssets: () => ({ js: '/x.js', css: [] }),
      music,
      collectionsDir: FIXTURES,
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
  });

  const post = (route: string, body: unknown = {}) =>
    fetch(`${url}/api/host${route}`, {
      method: 'POST',
      headers: { ...HOST, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const list = async (query = ''): Promise<SongsPage> =>
    (await (await fetch(`${url}/api/host/songs${query}`)).json()) as SongsPage;

  const join = async (names: string[]): Promise<void> => {
    for (const name of names) {
      await fetch(`${url}/api/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
    }
  };

  const login = async (): Promise<void> => {
    const toSpotify = await fetch(`${url}/api/host/spotify/login`, {
      redirect: 'manual',
    });
    const callback = new URL(toSpotify.headers.get('location')!);
    await fetch(`${url}${callback.pathname}${callback.search}`, {
      redirect: 'manual',
    });
  };

  it('lists the songs of the picked collections by year, with the source of the year', async () => {
    const page = await list();
    expect(page).toMatchObject({
      total: 3,
      scope: 3,
      switchedOff: 0,
      picked: ['fx-oldies'],
    });
    expect(page.items.map(({ title, year, source, switchedOn }) => [title, year, source, switchedOn])).toEqual([
      ['Bad, Bad Leroy Brown', 1973, 'printed', true],
      ['Say "Yes" Tonight', 1980, 'printed', true],
      ['The Whole of the Moon - 2004 Remaster', 1985, 'printed', true],
    ]);
    const both = await list('?collection=fx-mixed');
    expect(both.items.find(({ spotifyId }) => spotifyId === 'AAAAAAAAAAAAAAAAAAAAA2')).toMatchObject({
      year: 1985,
      source: 'printed',
    });
    expect(both.items.find(({ spotifyId }) => spotifyId === 'BBBBBBBBBBBBBBBBBBBBB1')).toMatchObject({
      year: 1984,
      source: 'spotify',
    });
  });

  it('filters by deck and searches title and artist without accents or case', async () => {
    expect((await list('?collection=all')).total).toBe(13);
    expect((await list('?collection=fx-sunny')).total).toBe(10);
    expect((await list('?collection=all&q=SLODKIEGO')).items.map(({ artist }) => artist)).toEqual(['Kombi']);
    expect((await list('?collection=all&q=kombi')).total).toBe(2);
    expect((await list('?collection=all&q=kombi 1986')).items.map(({ title }) => title)).toEqual(['Całuj mnie']);
    expect((await list('?collection=all&q=nothing like this')).total).toBe(0);
  });

  it('gives the first rows up to the limit, so the list loads more as the host scrolls', async () => {
    const first = await list('?collection=all&limit=5');
    expect(first).toMatchObject({ total: 13 });
    const all = await list('?collection=all&limit=50');
    expect(first.items.map(({ spotifyId }) => spotifyId)).toEqual(
      all.items.slice(0, 5).map(({ spotifyId }) => spotifyId),
    );
    expect(all.items).toHaveLength(13);
    expect((await fetch(`${url}/api/host/songs?limit=0`)).status).toBe(400);
  });

  it('switches many songs off and on at once', async () => {
    const ids = ['AAAAAAAAAAAAAAAAAAAAA1', 'AAAAAAAAAAAAAAAAAAAAA2'];
    expect((await post('/songs/switch', { spotifyIds: ids, switchedOn: false })).status).toBe(204);
    expect((await list('?tab=off')).items.map(({ spotifyId }) => spotifyId).sort()).toEqual(ids);
    expect((await post('/songs/switch', { spotifyIds: ids, switchedOn: true })).status).toBe(204);
    expect((await list('?tab=off')).total).toBe(0);
    expect((await post('/songs/switch', { spotifyIds: ['not an id'], switchedOn: true })).status).toBe(400);
    expect((await post('/songs/switch', { spotifyIds: ids })).status).toBe(400);
  });

  it('switches a song off and on, also twice, and the tabs follow', async () => {
    expect((await post('/songs/switch', { spotifyIds: ['AAAAAAAAAAAAAAAAAAAAA1'], switchedOn: false })).status).toBe(
      204,
    );
    expect((await post('/songs/switch', { spotifyIds: ['AAAAAAAAAAAAAAAAAAAAA1'], switchedOn: false })).status).toBe(
      204,
    );
    const off = await list('?tab=off');
    expect(off.items.map(({ spotifyId }) => spotifyId)).toEqual(['AAAAAAAAAAAAAAAAAAAAA1']);
    expect(off).toMatchObject({ total: 1, scope: 3, switchedOff: 1 });
    expect((await list('?tab=on')).total).toBe(2);
    expect(await (await fetch(`${url}/api/host/songs/switched-off-count`)).json()).toEqual({ count: 1 });
    expect(
      (await (await fetch(`${url}/api/host/collections`)).json()) as {
        deckSize: number;
      },
    ).toMatchObject({ deckSize: 2 });
    const status = (await (await fetch(`${url}/api/host/collections`)).json()) as CollectionPickStatus;
    expect(status.collections.find(({ code }) => code === 'fx-oldies')?.cards).toBe(2);
    expect((await post('/songs/switch', { spotifyIds: ['AAAAAAAAAAAAAAAAAAAAA1'], switchedOn: true })).status).toBe(
      204,
    );
    expect((await list('?tab=off')).total).toBe(0);
  });

  it('takes a song switched off out of the running game, but not the song in play', async () => {
    await join(['Kasia', 'Ola']);
    await login();
    await post('/music/speaker', { deviceId: 'sonos-salon' });
    await post('/collections', { picked: ['fx-oldies', 'fx-mixed'] });
    expect((await post('/game/start')).status).toBe(204);
    const { table } = await createGameDocument(store).get();
    const playing = table!.turn.card.spotifyId;
    const [next] = table!.deck.map(({ spotifyId }) => spotifyId);
    expect(table!.deck).toHaveLength(1);

    await post('/songs/switch', { spotifyIds: [next], switchedOn: false });
    await post('/songs/switch', { spotifyIds: [playing], switchedOn: false });
    const after = (await createGameDocument(store).get()).table!;
    expect(after.deck.map(({ spotifyId }) => spotifyId)).not.toContain(next);
    expect(after.turn.card.spotifyId).toBe(playing);
    await post('/songs/switch', { spotifyIds: [next], switchedOn: true });
    expect((await createGameDocument(store).get()).table!.deck.map(({ spotifyId }) => spotifyId)).not.toContain(next);
  });

  it('plays a preview on the speaker in the lobby, and refuses it during a game', async () => {
    expect((await post('/songs/AAAAAAAAAAAAAAAAAAAAA1/preview')).status).toBe(409);
    await login();
    await post('/music/speaker', { deviceId: 'sonos-salon' });
    expect((await post('/songs/AAAAAAAAAAAAAAAAAAAAA1/preview')).status).toBe(204);
    expect(music.calls.at(-1)).toEqual({
      action: 'play',
      deviceId: 'sonos-salon',
      trackUri: 'spotify:track:AAAAAAAAAAAAAAAAAAAAA1',
      positionMs: 0,
    });
    await join(['Kasia', 'Ola']);
    await post('/collections', { picked: ['fx-oldies', 'fx-mixed'] });
    await post('/game/start');
    const before = music.calls.length;
    const refused = await post('/songs/AAAAAAAAAAAAAAAAAAAAA1/preview');
    expect([refused.status, ((await refused.json()) as { error: string }).error]).toEqual([400, 'already-started']);
    expect(music.calls).toHaveLength(before);
  });

  it('stops the preview on the speaker in the lobby, the Background music comes back, and refuses it during a game', async () => {
    await login();
    await post('/music/speaker', { deviceId: 'sonos-salon' });
    const atStop = music.calls.length;
    expect((await post('/songs/preview/stop')).status).toBe(204);
    expect(music.calls.slice(atStop)).toEqual([
      { action: 'pause', deviceId: 'sonos-salon' },
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 25 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: expect.stringMatching(/^spotify:track:/), positionMs: 0 },
    ]);
    await join(['Kasia', 'Ola']);
    await post('/collections', { picked: ['fx-oldies', 'fx-mixed'] });
    await post('/game/start');
    const before = music.calls.length;
    const refused = await post('/songs/preview/stop');
    expect([refused.status, ((await refused.json()) as { error: string }).error]).toEqual([400, 'already-started']);
    expect(music.calls).toHaveLength(before);
  });

  it('ends the preview at the game start, so the end of a short game plays the Background music', async () => {
    await login();
    await post('/music/speaker', { deviceId: 'sonos-salon' });
    await join(['Kasia', 'Ola']);
    await post('/collections', { picked: ['fx-oldies', 'fx-mixed'] });
    await post('/songs/AAAAAAAAAAAAAAAAAAAAA1/preview');
    await post('/game/start');

    const atEnd = music.calls.length;
    await post('/game/end-game');

    expect(music.calls.slice(atEnd)).toEqual([
      { action: 'pause', deviceId: 'sonos-salon' },
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 25 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: expect.stringMatching(/^spotify:track:/), positionMs: 0 },
    ]);
  });

  it('gives an edited title to the song in play, so the answer check uses it', async () => {
    await join(['Kasia', 'Ola']);
    await login();
    await post('/music/speaker', { deviceId: 'sonos-salon' });
    await post('/collections', { picked: ['fx-oldies', 'fx-mixed'] });
    await post('/game/start');
    const { card } = (await createGameDocument(store).get()).table!.turn;
    const edit = await fetch(`${url}/api/host/songs/${card.spotifyId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Zupełnie Nowy Tytuł', artist: 'Nowy Zespół', year: card.year }),
    });
    expect(edit.status).toBe(204);
    const after = (await createGameDocument(store).get()).table!.turn.card;
    expect(after).toMatchObject({ title: 'Zupełnie Nowy Tytuł', artist: 'Nowy Zespół' });
    expect(checkAnswer({ title: 'zupelnie nowy tytul', artist: 'Nowy Zespol' }, after).correct).toBe(true);
    expect(checkAnswer({ title: card.title, artist: card.artist }, after).correct).toBe(false);
  });
  describe('a saved year during a game', () => {
    const put = (spotifyId: string, body: object) =>
      fetch(`${url}/api/host/songs/${spotifyId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

    const startGame = async (): Promise<void> => {
      await join(['Kasia', 'Ola']);
      await login();
      await post('/music/speaker', { deviceId: 'sonos-salon' });
      await post('/collections', { picked: ['fx-oldies', 'fx-mixed'] });
      await post('/game/start');
    };

    it('gives the new year to the card in play and to the coming deck, so the reveal and the hit check use it', async () => {
      await startGame();
      const { turn, deck } = (await createGameDocument(store).get()).table!;
      const [coming] = deck;
      expect((await put(turn.card.spotifyId, { ...turn.card, year: turn.card.year + 1 })).status).toBe(204);
      expect((await put(coming!.spotifyId, { ...coming!, year: coming!.year + 2 })).status).toBe(204);
      const after = (await createGameDocument(store).get()).table!;
      expect(after.turn.card.year).toBe(turn.card.year + 1);
      expect(after.deck[0]!.year).toBe(coming!.year + 2);
    });

    it('keeps the year when a text save fails after it, and a retry finishes the save', async () => {
      const { put: realPut } = store;
      const failing = jest.spyOn(store, 'put').mockImplementation((key, ...rest) => {
        if (key === 'songEdits') {
          return Promise.reject(new Error('disk full'));
        }

        return realPut.call(store, key, ...rest);
      });
      const body = { title: 'Nowy', artist: 'Zespół', year: 1980, confirmed: true };
      expect((await put('AAAAAAAAAAAAAAAAAAAAA1', body)).status).toBe(500);
      failing.mockRestore();
      expect((await put('AAAAAAAAAAAAAAAAAAAAA1', body)).status).toBe(204);
      expect((await list()).items.find(({ spotifyId }) => spotifyId === 'AAAAAAAAAAAAAAAAAAAAA1')).toMatchObject({
        title: 'Nowy',
        year: 1980,
        source: 'fixed',
      });
    });
  });
});

describe('the song editor with a deck of Spotify links only', () => {
  let app: Awaited<ReturnType<typeof startLinkOnlyApp>>;

  beforeEach(async () => {
    app = await startLinkOnlyApp();
    await app.readyToStart();
    await app.post('/host/game/start');
  });
  afterEach(() => app.stop());

  const kept = async (key: string) => (await app.store.get<Record<string, unknown>>(key))?.value ?? {};
  /** `years` is saved with the number of its renames (`savedData.ts`). */
  const keptYears = async () =>
    (await app.store.get<{ dataVersion: number; data: YearsMap }>('years'))?.value ?? { dataVersion: 1, data: {} };
  const shownCard = async (): Promise<Card> => (await app.stored()).players[0]!.timeline[0]!;
  const put = (card: Card, body: Partial<Card> & { confirmed?: boolean }) =>
    app.send('PUT', `/host/songs/${card.spotifyId}`, { ...card, ...body });

  it('does not keep the Spotify title and artist when the host fixes only the year', async () => {
    const card = await shownCard();
    expect((await put(card, { year: card.year + 1 })).status).toBe(204);
    expect(await kept('songEdits')).toEqual({});
    expect(await keptYears()).toMatchObject({
      dataVersion: 1,
      data: { [card.spotifyId]: { status: 'fixed', year: card.year + 1 } },
    });
  });

  it('keeps only the text the host changed', async () => {
    const card = await shownCard();
    await put(card, { title: 'Moja nazwa' });
    expect(await kept('songEdits')).toEqual({ [card.spotifyId]: { title: 'Moja nazwa' } });
    await put(card, { title: 'Moja nazwa', artist: 'Mój zespół' });
    expect(await kept('songEdits')).toEqual({ [card.spotifyId]: { title: 'Moja nazwa', artist: 'Mój zespół' } });
  });

  it('does not keep the Spotify year when the host only confirms it', async () => {
    const card = await shownCard();
    expect((await put(card, { confirmed: true })).status).toBe(204);
    expect((await keptYears()).data[card.spotifyId]).not.toMatchObject({ status: 'fixed' });
  });
});
