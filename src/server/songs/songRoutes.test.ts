import type { Server } from 'http';
import type { AddressInfo } from 'net';
import path from 'path';

import type { DecksStatus } from '../../shared/decks';
import type { SongsPage } from '../../shared/songs';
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
const FIXTURES = path.join(__dirname, '../decks/fixtures');

describe('listedRow', () => {
  const card = (trackId: string, title = `Song ${trackId}`): Card => ({ trackId, title, artist: 'Band', year: 1980 });
  const linkOnly = (trackId: string) => ({ trackId, title: '', artist: '', year: undefined });
  const game = (step: 'guessing' | 'revealed'): GameState => ({
    ...newGame(),
    phase: 'playing',
    players: [
      {
        id: 'p',
        name: 'P',
        color: '#000000',
        avatar: 'avatar-1',
        token: 't',
        joinedAt: '',
        phone: true,
        tokens: 2,
        timeline: [card('START')],
        stats: { steals: 0, right: 0 },
      },
    ],
    table: {
      paused: false,
      pending: [],
      editions: [],
      deck: [card('NEXT')],
      upcoming: ['LATER'],
      discard: [card('GONE')],
      order: ['p'],
      turnIndex: 0,
      round: 1,
      target: 10,
      turn: { ...newTurn('p', card('TURN')), step },
      tieBreak: null,
      lastTrade: null,
    },
  });

  it('lists a track with only a link once a screen has shown it, with the text and year of the game', () => {
    expect(listedRow(linkOnly('START'), game('guessing'))).toEqual({
      trackId: 'START',
      title: 'Song START',
      artist: 'Band',
      year: 1980,
    });
    expect(listedRow(linkOnly('TURN'), game('revealed'))?.title).toBe('Song TURN');
  });

  it('does not list a track with only a link before it was played, nor in the lobby', () => {
    expect(listedRow(linkOnly('NEXT'), game('guessing'))).toBeUndefined();
    expect(listedRow(linkOnly('LATER'), game('guessing'))).toBeUndefined();
    // A skipped or removed card sits on the discard pile and no screen showed it
    expect(listedRow(linkOnly('GONE'), game('guessing'))).toBeUndefined();
    expect(listedRow(linkOnly('START'), newGame())).toBeUndefined();
  });

  it('never lists the song of the turn before its reveal, also from a full deck file', () => {
    expect(listedRow(linkOnly('TURN'), game('guessing'))).toBeUndefined();
    expect(listedRow(card('TURN'), game('guessing'))).toBeUndefined();
    expect(listedRow(card('TURN'), game('revealed'))).toEqual(card('TURN'));
    expect(listedRow(card('NEXT'), game('guessing'))).toEqual(card('NEXT'));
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
      decksDir: FIXTURES,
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

  it('lists the songs of the picked decks by year, with the source of the year', async () => {
    const page = await list();
    expect(page).toMatchObject({
      page: 1,
      total: 3,
      scope: 3,
      disabled: 0,
      picked: ['aaae0001'],
    });
    expect(page.items.map(({ title, year, source, enabled }) => [title, year, source, enabled])).toEqual([
      ['Bad, Bad Leroy Brown', 1973, 'card', true],
      ['Say "Yes" Tonight', 1980, 'card', true],
      ['The Whole of the Moon - 2004 Remaster', 1985, 'card', true],
    ]);
    // Edition 0002 is not a printed one: its years are Spotify years, but a song that 0001 prints keeps the printed year
    const both = await list('?deck=aaae0002');
    expect(both.items.find(({ trackId }) => trackId === 'AAAAAAAAAAAAAAAAAAAAA2')).toMatchObject({
      year: 1985,
      source: 'card',
    });
    expect(both.items.find(({ trackId }) => trackId === 'BBBBBBBBBBBBBBBBBBBBB1')).toMatchObject({
      year: 1984,
      source: 'spotify',
    });
  });

  it('filters by deck and searches title and artist without accents or case', async () => {
    expect((await list('?deck=all')).total).toBe(13);
    expect((await list('?deck=aaae0004')).total).toBe(10);
    expect((await list('?deck=all&q=SLODKIEGO')).items.map(({ artist }) => artist)).toEqual(['Kombi']);
    expect((await list('?deck=all&q=kombi')).total).toBe(2);
    expect((await list('?deck=all&q=kombi 1986')).items.map(({ title }) => title)).toEqual(['Całuj mnie']);
    expect((await list('?deck=all&q=nothing like this')).total).toBe(0);
  });

  it('pages the list', async () => {
    const page = await list('?deck=all&page=2');
    expect(page).toMatchObject({ page: 2, total: 13, pageSize: 50 });
    expect(page.items).toHaveLength(0);
    expect((await fetch(`${url}/api/host/songs?page=0`)).status).toBe(400);
  });

  it('switches a song off and on, and the tabs follow', async () => {
    expect((await post('/songs/AAAAAAAAAAAAAAAAAAAAA1', { enabled: false })).status).toBe(204);
    expect((await post('/songs/AAAAAAAAAAAAAAAAAAAAA1', { enabled: false })).status).toBe(204);
    const off = await list('?tab=off');
    expect(off.items.map(({ trackId }) => trackId)).toEqual(['AAAAAAAAAAAAAAAAAAAAA1']);
    expect(off).toMatchObject({ total: 1, scope: 3, disabled: 1 });
    expect((await list('?tab=on')).total).toBe(2);
    expect(await (await fetch(`${url}/api/host/songs/disabled-count`)).json()).toEqual({ count: 1 });
    // The deck of the next game leaves it out
    expect(
      (await (await fetch(`${url}/api/host/decks`)).json()) as {
        deckSize: number;
      },
    ).toMatchObject({ deckSize: 2 });
    // The deck tile of the lobby counts the songs that are on
    const status = (await (await fetch(`${url}/api/host/decks`)).json()) as DecksStatus;
    expect(status.editions.find(({ code }) => code === 'aaae0001')?.cards).toBe(2);
    expect((await post('/songs/AAAAAAAAAAAAAAAAAAAAA1', { enabled: true })).status).toBe(204);
    expect((await list('?tab=off')).total).toBe(0);
    expect((await post('/songs/not%20an%20id', { enabled: true })).status).toBe(400);
    expect((await post('/songs/AAAAAAAAAAAAAAAAAAAAA1', {})).status).toBe(400);
  });

  it('takes a song switched off out of the running game, but not the song in play', async () => {
    await join(['Kasia', 'Ola']);
    await login();
    await post('/music/speaker', { deviceId: 'sonos-salon' });
    await post('/decks', { picked: ['aaae0001', 'aaae0002'] });
    expect((await post('/game/start')).status).toBe(204);
    const { table } = await createGameDocument(store).get();
    const playing = table!.turn.card.trackId;
    // 4 cards, 2 start cards and the card in play: one card is left
    const [next] = table!.deck.map(({ trackId }) => trackId);
    expect(table!.deck).toHaveLength(1);

    await post(`/songs/${next}`, { enabled: false });
    await post(`/songs/${playing}`, { enabled: false });
    const after = (await createGameDocument(store).get()).table!;
    expect(after.deck.map(({ trackId }) => trackId)).not.toContain(next);
    expect(after.turn.card.trackId).toBe(playing);
    // A song switched on again does not come back into this game
    await post(`/songs/${next}`, { enabled: true });
    expect((await createGameDocument(store).get()).table!.deck.map(({ trackId }) => trackId)).not.toContain(next);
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
    await post('/decks', { picked: ['aaae0001', 'aaae0002'] });
    await post('/game/start');
    const before = music.calls.length;
    const refused = await post('/songs/AAAAAAAAAAAAAAAAAAAAA1/preview');
    expect([refused.status, ((await refused.json()) as { error: string }).error]).toEqual([400, 'already-started']);
    expect(music.calls).toHaveLength(before);
  });

  it('stops the preview on the speaker in the lobby, and refuses it during a game', async () => {
    await login();
    await post('/music/speaker', { deviceId: 'sonos-salon' });
    expect((await post('/songs/preview/stop')).status).toBe(204);
    expect(music.calls.at(-1)).toEqual({ action: 'pause', deviceId: 'sonos-salon' });
    await join(['Kasia', 'Ola']);
    await post('/decks', { picked: ['aaae0001', 'aaae0002'] });
    await post('/game/start');
    const before = music.calls.length;
    const refused = await post('/songs/preview/stop');
    expect([refused.status, ((await refused.json()) as { error: string }).error]).toEqual([400, 'already-started']);
    expect(music.calls).toHaveLength(before);
  });

  it('gives an edited title to the song in play, so the answer check uses it', async () => {
    await join(['Kasia', 'Ola']);
    await login();
    await post('/music/speaker', { deviceId: 'sonos-salon' });
    await post('/decks', { picked: ['aaae0001', 'aaae0002'] });
    await post('/game/start');
    const { card } = (await createGameDocument(store).get()).table!.turn;
    const edit = await fetch(`${url}/api/host/songs/${card.trackId}`, {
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
    const put = (trackId: string, body: object) =>
      fetch(`${url}/api/host/songs/${trackId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

    const startGame = async (): Promise<void> => {
      await join(['Kasia', 'Ola']);
      await login();
      await post('/music/speaker', { deviceId: 'sonos-salon' });
      await post('/decks', { picked: ['aaae0001', 'aaae0002'] });
      await post('/game/start');
    };

    it('gives the new year to the card in play and to the coming deck, so the reveal and the hit check use it', async () => {
      await startGame();
      const { turn, deck } = (await createGameDocument(store).get()).table!;
      const [coming] = deck;
      expect((await put(turn.card.trackId, { ...turn.card, year: turn.card.year + 1 })).status).toBe(204);
      expect((await put(coming!.trackId, { ...coming!, year: coming!.year + 2 })).status).toBe(204);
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
      expect((await list()).items.find(({ trackId }) => trackId === 'AAAAAAAAAAAAAAAAAAAAA1')).toMatchObject({
        title: 'Nowy',
        year: 1980,
        source: 'manual',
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
  /** A card a screen has shown (the list shows it), so the editor can open it. */
  const shownCard = async (): Promise<Card> => (await app.stored()).players[0]!.timeline[0]!;
  const put = (card: Card, body: Partial<Card> & { confirmed?: boolean }) =>
    app.send('PUT', `/host/songs/${card.trackId}`, { ...card, ...body });

  it('does not keep the Spotify title and artist when the host fixes only the year', async () => {
    const card = await shownCard();
    expect((await put(card, { year: card.year + 1 })).status).toBe(204);
    expect(await kept('songEdits')).toEqual({});
    expect((await kept('years'))[card.trackId]).toMatchObject({ status: 'fixed', year: card.year + 1 });
  });

  it('keeps only the text the host changed', async () => {
    const card = await shownCard();
    await put(card, { title: 'Moja nazwa' });
    expect(await kept('songEdits')).toEqual({ [card.trackId]: { title: 'Moja nazwa' } });
    await put(card, { title: 'Moja nazwa', artist: 'Mój zespół' });
    expect(await kept('songEdits')).toEqual({ [card.trackId]: { title: 'Moja nazwa', artist: 'Mój zespół' } });
  });

  it('does not keep the Spotify year when the host only confirms it', async () => {
    const card = await shownCard();
    expect((await put(card, { confirmed: true })).status).toBe(204);
    expect((await kept('years'))[card.trackId]).not.toMatchObject({ status: 'fixed' });
  });
});
