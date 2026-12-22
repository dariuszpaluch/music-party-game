import { chmodSync, cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import fsPromises from 'fs/promises';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

import type { CollectionPickStatus } from '../../shared/collections';
import type { JoinedPlayer } from '../../shared/game';
import type { SongsPage } from '../../shared/songs';
import { createApp, stopApp } from '../app';
import * as confirmedYear from '../collections/confirmedYear';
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
  const linkOnly = (spotifyId: string) => ({
    spotifyId,
    title: '',
    artist: '',
    year: undefined,
    yearStatus: undefined,
    proposedMusicBrainz: undefined,
    proposedAi: undefined,
  });
  const fullRow = (spotifyId: string) => ({
    ...card(spotifyId),
    yearStatus: undefined,
    proposedMusicBrainz: undefined,
    proposedAi: undefined,
  });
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
      yearStatus: undefined,
      proposedMusicBrainz: undefined,
      proposedAi: undefined,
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
    expect(listedRow(fullRow('TURN'), game('placing'))).toBeUndefined();
    expect(listedRow(fullRow('TURN'), game('revealed'))).toEqual(fullRow('TURN'));
    expect(listedRow(fullRow('NEXT'), game('placing'))).toEqual(fullRow('NEXT'));
  });
});

describe('song list routes (host)', () => {
  let store: KvStore;
  let app: ReturnType<typeof createApp>;
  let server: Server;
  let url: string;
  let music: FakeMusic;
  let dir: string;

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'song-routes-'));
    cpSync(FIXTURES, dir, { recursive: true });
    store = new KvStore(':memory:');
    music = createFakeMusic();
    app = createApp({
      store,
      rootDir: path.join(__dirname, '../..'),
      version: 'test',
      pageAssets: () => ({ js: '/x.js', css: [] }),
      music,
      collectionsDir: dir,
      random: () => 0,
      stealMs: 0,
    });
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    stopApp(app);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    store.close();
    chmodSync(dir, 0o755);
    rmSync(dir, { recursive: true });
  });

  const post = (route: string, body: unknown = {}) =>
    fetch(`${url}/api/host${route}`, {
      method: 'POST',
      headers: { ...HOST, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const list = async (query = ''): Promise<SongsPage> =>
    (await (await fetch(`${url}/api/host/songs${query}`)).json()) as SongsPage;

  const join = async (names: string[]): Promise<JoinedPlayer[]> => {
    const joinedPlayers: JoinedPlayer[] = [];

    for (const name of names) {
      const res = await fetch(`${url}/api/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      joinedPlayers.push((await res.json()) as JoinedPlayer);
    }

    return joinedPlayers;
  };

  // Node closes the stream of a response that nothing holds, and then the server sees no TV
  const tvStreams: Response[] = [];

  const openTv = async (): Promise<void> => {
    const stream = await fetch(`${url}/api/host/events`, { headers: HOST });
    tvStreams.push(stream);
    expect(stream.status).toBe(200);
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
      ['Bad, Bad Leroy Brown', 1973, 'csv', true],
      ['Say "Yes" Tonight', 1980, 'csv', true],
      ['The Whole of the Moon - 2004 Remaster', 1985, 'csv', true],
    ]);
    const both = await list('?collection=fx-mixed');
    expect(both.items.find(({ spotifyId }) => spotifyId === 'AAAAAAAAAAAAAAAAAAAAA2')).toMatchObject({
      year: 1985,
      source: 'csv',
    });
    expect(both.items.find(({ spotifyId }) => spotifyId === 'BBBBBBBBBBBBBBBBBBBBB1')).toMatchObject({
      year: 1984,
      source: 'csv',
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

  it('gives the edited song also when the search or the tab leaves it out', async () => {
    const id = 'AAAAAAAAAAAAAAAAAAAAA1';
    const page = await list(`?q=yes&tab=unsure&edited=${id}`);
    expect(page.items).toEqual([]);
    expect(page.edited).toMatchObject({ spotifyId: id, year: 1973 });
    expect(await list()).not.toHaveProperty('edited');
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
    await openTv();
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
    await openTv();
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
  describe('a saved year', () => {
    const KOMBI = 'BBBBBBBBBBBBBBBBBBBBB1';
    const KOMBI_SONG = { title: 'Słodkiego miłego życia', artist: 'Kombi' };
    const send = (method: string, route: string, body: object) =>
      fetch(`${url}/api/host/songs/${route}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    const put = (spotifyId: string, body: object) => send('PUT', spotifyId, body);
    const file = (name: string): string => readFileSync(path.join(dir, name), 'utf8');
    const kombi = async () => (await list('?collection=all')).items.find(({ spotifyId }) => spotifyId === KOMBI);

    const startGame = async (): Promise<JoinedPlayer[]> => {
      const joinedPlayers = await join(['Kasia', 'Ola']);
      await login();
      await post('/music/speaker', { deviceId: 'sonos-salon' });
      await post('/collections', { picked: ['fx-sunny'] });
      await post('/game/start');

      return joinedPlayers;
    };

    it('gives the new year to the card in play and to the coming deck, so the reveal and the hit check use it', async () => {
      await startGame();
      const { turn, deck } = (await createGameDocument(store).get()).table!;
      const [coming] = deck;
      expect(
        (
          await put(turn.card.spotifyId, {
            ...turn.card,
            year: turn.card.year + 1,
          })
        ).status,
      ).toBe(204);
      expect(
        (
          await send('PUT', `${coming!.spotifyId}/year`, {
            year: coming!.year + 2,
          })
        ).status,
      ).toBe(204);
      const after = (await createGameDocument(store).get()).table!;
      expect(after.turn.card.year).toBe(turn.card.year + 1);
      expect(after.deck[0]!.year).toBe(coming!.year + 2);
      expect(file('fx-sunny.csv')).toContain(
        `,${turn.card.year + 1},https://open.spotify.com/track/${turn.card.spotifyId},confirmed`,
      );
    });

    it.each([
      { editor: 'the song editor', route: '', text: { title: 'New Title', artist: 'New Band' } },
      { editor: 'the year buttons', route: '/year', text: {} },
    ])('keeps the edit of the song in play after an Undo of the Ask step: $editor', async ({ route, text }) => {
      const joinedPlayers = await startGame();
      const { turn } = (await createGameDocument(store).get()).table!;
      const { spotifyId } = turn.card;
      const active = joinedPlayers.find(({ playerId }) => playerId === turn.playerId)!;
      const play = (action: string, body: object) =>
        fetch(`${url}/api/player/${action}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Player-Key': active.playerKey },
          body: JSON.stringify(body),
        });
      expect((await send('PUT', `${spotifyId}/year`, { year: 1990 })).status).toBe(204);
      expect((await play('confirm', { position: 0 })).status).toBe(204);
      expect((await play('ask', { knows: true })).status).toBe(204);

      expect((await send('PUT', `${spotifyId}${route}`, { ...text, year: 1970 })).status).toBe(204);
      expect((await post('/game/undo', { move: 'ask-yes', depth: 1 })).status).toBe(204);

      const after = (await createGameDocument(store).get()).table!.turn;
      expect(after.ask).toBe('open');
      expect(after.card).toEqual({ ...turn.card, ...text, year: 1970 });
    });

    it('writes the year and `confirmed` into the CSV row, also when the year stays the same', async () => {
      expect((await put(KOMBI, { ...KOMBI_SONG, year: 1984 })).status).toBe(204);
      expect(file('fx-mixed.csv')).toContain(`,1984,https://open.spotify.com/track/${KOMBI},confirmed`);
      expect(await kombi()).toMatchObject({ year: 1984, source: 'confirmed' });
      expect((await put(KOMBI, { ...KOMBI_SONG, year: 1983 })).status).toBe(204);
      expect(file('fx-mixed.csv')).toContain(
        `Kombi,Słodkiego miłego życia,1983,https://open.spotify.com/track/${KOMBI},confirmed`,
      );
      expect(await kombi()).toMatchObject({ year: 1983, source: 'confirmed' });
    });

    it('"Zostaw" writes `confirmed` with the year of the file', async () => {
      expect((await send('PUT', `${KOMBI}/year`, { year: 1984 })).status).toBe(204);
      expect(file('fx-mixed.csv')).toContain(`,1984,https://open.spotify.com/track/${KOMBI},confirmed`);
      expect(await kombi()).toMatchObject({ year: 1984, source: 'confirmed' });
    });

    it('changes the year in every file of the song, also in a file with the old year_source column', async () => {
      const link = 'https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAA1';
      writeFileSync(
        path.join(dir, 'fx-oldies.csv'),
        `card,artist,title,year,year_source,spotify\n1,Jim Croce,Leroy Brown,1973,card,${link}\n`,
      );
      expect((await send('PUT', 'AAAAAAAAAAAAAAAAAAAAA1/year', { year: 1974 })).status).toBe(204);
      expect(file('fx-oldies.csv')).toContain(`,1974,card,${link},confirmed`);
      expect(file('fx-sunny.csv')).toContain(`,1974,${link},confirmed`);
      const changed = (await list()).items.find(({ spotifyId }) => spotifyId === 'AAAAAAAAAAAAAAAAAAAAA1');
      expect(changed).toMatchObject({ year: 1974, source: 'confirmed' });
    });

    it('refuses a bad year and an unknown song', async () => {
      expect((await send('PUT', `${KOMBI}/year`, { year: 1899 })).status).toBe(400);
      expect((await send('PUT', 'NOPE/year', { year: 2000 })).status).toBe(404);
    });

    it('says the folder is read only and changes nothing', async () => {
      const before = file('fx-mixed.csv');
      chmodSync(dir, 0o555);
      const refused = await put(KOMBI, {
        title: 'Nowy',
        artist: 'Kombi',
        year: 1983,
      });
      expect([refused.status, await refused.json()]).toEqual([409, { error: 'collections-read-only' }]);
      expect(file('fx-mixed.csv')).toBe(before);
      expect(await kombi()).toMatchObject({
        title: KOMBI_SONG.title,
        year: 1984,
        source: 'csv',
      });
    });

    it('says the year was not saved when no collection file took it, and changes nothing', async () => {
      const before = file('fx-mixed.csv');
      jest.spyOn(confirmedYear, 'writeConfirmedYear').mockResolvedValue(0);

      try {
        const refused = await send('PUT', `${KOMBI}/year`, { year: 1983 });
        expect([refused.status, await refused.json()]).toEqual([409, { error: 'year-not-written' }]);
        const edited = await put(KOMBI, { ...KOMBI_SONG, year: 1983 });
        expect([edited.status, await edited.json()]).toEqual([409, { error: 'year-not-written' }]);
      } finally {
        jest.restoreAllMocks();
      }

      expect(file('fx-mixed.csv')).toBe(before);
      expect(await kombi()).toMatchObject({ year: 1984, source: 'csv' });
    });

    it('shows the error when a file fails after the first one, changes nothing, and the next save writes all files', async () => {
      const link = 'https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAA1';
      const names = readdirSync(dir).sort();
      const oldies = file('fx-oldies.csv');
      const locked = Object.assign(new Error('file is locked'), { code: 'EACCES' });
      const { rename } = fsPromises;
      jest.spyOn(fsPromises, 'rename').mockImplementationOnce(rename).mockRejectedValueOnce(locked);
      const body = { year: 1974 };

      const refused = await send('PUT', 'AAAAAAAAAAAAAAAAAAAAA1/year', body);
      expect([refused.status, await refused.json()]).toEqual([409, { error: 'collections-read-only' }]);
      expect(file('fx-oldies.csv')).toBe(oldies);
      expect(file('fx-sunny.csv')).toContain(`,1973,${link}\n`);
      expect(readdirSync(dir).sort()).toEqual(names);

      expect((await send('PUT', 'AAAAAAAAAAAAAAAAAAAAA1/year', body)).status).toBe(204);
      expect(file('fx-oldies.csv')).toContain(`,1974,${link},confirmed`);
      expect(file('fx-sunny.csv')).toContain(`,1974,${link},confirmed`);
    });

    it('keeps the year when a text save fails after it, and a retry finishes the save', async () => {
      const { put: realPut } = store;
      const failing = jest.spyOn(store, 'put').mockImplementation((key, ...rest) => {
        if (key === 'songEdits') {
          return Promise.reject(new Error('disk full'));
        }

        return realPut.call(store, key, ...rest);
      });
      const body = { title: 'Nowy', artist: 'Kombi', year: 1980 };
      expect((await put(KOMBI, body)).status).toBe(500);
      failing.mockRestore();
      expect((await put(KOMBI, body)).status).toBe(204);
      expect(await kombi()).toMatchObject({
        title: 'Nowy',
        year: 1980,
        source: 'confirmed',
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
  const links = (): string => readFileSync(path.join(app.dir, 'links.csv'), 'utf8');
  const shownCard = async (): Promise<Card> => (await app.stored()).players[0]!.timeline[0]!;
  const put = (card: Card, body: Partial<Card>) =>
    app.send('PUT', `/host/songs/${card.spotifyId}`, { ...card, ...body });

  it('writes only the year into the file when the host fixes only the year, not the Spotify title and artist', async () => {
    const card = await shownCard();
    expect((await put(card, { year: card.year + 1 })).status).toBe(204);
    expect(await kept('songEdits')).toEqual({});
    expect(links()).toContain(`https://open.spotify.com/track/${card.spotifyId},${card.year + 1},confirmed\n`);
    expect(links()).not.toContain(card.title);
  });

  it('keeps only the text the host changed', async () => {
    const card = await shownCard();
    await put(card, { title: 'Moja nazwa' });
    expect(await kept('songEdits')).toEqual({ [card.spotifyId]: { title: 'Moja nazwa' } });
    await put(card, { title: 'Moja nazwa', artist: 'Mój zespół' });
    expect(await kept('songEdits')).toEqual({ [card.spotifyId]: { title: 'Moja nazwa', artist: 'Mój zespół' } });
  });

  it('does not write the Spotify year when the host saves it unchanged', async () => {
    const before = links();
    expect((await put(await shownCard(), {})).status).toBe(204);
    expect(links()).toBe(before);
  });
});
