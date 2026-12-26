import { once } from 'events';
import express from 'express';
import { chmodSync, cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import fsPromises from 'fs/promises';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

import type { CollectionPickStatus } from '../../shared/collections';
import type { SongsPage } from '../../shared/songs';
import * as confirmedYear from '../collections/confirmedYear';
import { loadCollections } from '../collections/loadCollections';
import { KvStore } from '../core';
import { checkAnswer } from '../game/answer';
import { createGameDocument } from '../game/gameStore';
import type { Card } from '../game/state';
import { createFakeMusic, type FakeMusic } from '../music/fakeMusic';
import { card, lobby, runningGame, startedGame } from '../testing/gameFixtures';
import { LINK_ONLY_GUESTS, startLinkOnlyApp } from '../testing/linkOnlyApp';
import { errorOf, startTestParty, type TestParty } from '../testing/testParty';
import { createSongEdits } from './songEdits';
import { createSongRoutes } from './songRoutes';
import { createSwitchedOffSongs } from './switchedOffSongs';

const GUESTS = { players: ['Kasia', 'Ola'], collections: ['fx-oldies', 'fx-mixed'] };
const FIXTURES = path.join(__dirname, '../collections/fixtures');

describe('GET /songs', () => {
  it.each(['the Collections', 'the songs to check', 'the Switched-off songs'])(
    'hides the song of a turn that starts while the route reads %s',
    async (slowRead) => {
      const store = new KvStore(':memory:');
      const game = createGameDocument(store);
      const cards = [card(1, 1960), card(2, 1970), card(3, 1980)];
      const [oldies] = (await loadCollections(FIXTURES)).collections;
      const rows = cards.map((song) => ({ ...oldies.rows[0], ...song }));

      const read = async <T>(name: string, value: T): Promise<T> => {
        if (name === slowRead) {
          await game.set(runningGame(lobby('Kasia'), cards));
        }

        return value;
      };

      const { host } = createSongRoutes({
        catalog: () => read('the Collections', { collections: [{ ...oldies, rows }], picked: [oldies.code] }),
        findSongsToCheck: () => read('the songs to check', new Set<string>()),
        switchedOffSongs: {
          ...createSwitchedOffSongs({ store }),
          list: () => read('the Switched-off songs', []),
        },
        game,
        confirmYear: jest.fn(),
        changeGame: jest.fn(),
        speaker: { playOverBackground: jest.fn(), returnToBackground: jest.fn() },
        songEdits: createSongEdits({ store }),
      });
      const server = express().use(host).listen(0, '127.0.0.1');
      await once(server, 'listening');

      try {
        const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/songs`);
        const { items } = (await res.json()) as SongsPage;
        expect(items.map(({ spotifyId }) => spotifyId)).toEqual(['song-1', 'song-3']);
      } finally {
        server.closeAllConnections();
        server.close();
        store.close();
      }
    },
  );
});

describe('song list routes (host)', () => {
  let party: TestParty;
  let music: FakeMusic;
  let dir: string;

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'song-routes-'));
    cpSync(FIXTURES, dir, { recursive: true });
    music = createFakeMusic();
    party = await startTestParty({ music, collectionsDir: dir, stealMs: 0 });
  });
  afterEach(async () => {
    await party.stop();
    chmodSync(dir, 0o755);
    rmSync(dir, { recursive: true });
  });

  const post = (route: string, body?: unknown) => party.send(`/api/host${route}`, body);
  const list = async (query = ''): Promise<SongsPage> =>
    (await (await fetch(`${party.url}/api/host/songs${query}`)).json()) as SongsPage;

  // Node closes the stream of a response that nothing holds, and then the server sees no TV
  const tvStreams: Response[] = [];

  const openTv = async (): Promise<void> => {
    const stream = await fetch(`${party.url}/api/host/events`);
    tvStreams.push(stream);
    expect(stream.status).toBe(200);
  };

  it('lists the songs of the picked collections by year, with the source of the year', async () => {
    const page = await list();
    expect(page).toMatchObject({
      total: 3,
      tabCounts: { all: 3, off: 0 },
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
    expect((await fetch(`${party.url}/api/host/songs?limit=0`)).status).toBe(400);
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
    expect(off).toMatchObject({ total: 1, tabCounts: { all: 3, off: 1 } });
    expect((await list('?tab=on')).total).toBe(2);
    expect(await (await fetch(`${party.url}/api/host/songs/switched-off-count`)).json()).toEqual({ count: 1 });
    expect(
      (await (await fetch(`${party.url}/api/host/collections`)).json()) as {
        deckSize: number;
      },
    ).toMatchObject({ deckSize: 2 });
    const status = (await (await fetch(`${party.url}/api/host/collections`)).json()) as CollectionPickStatus;
    expect(status.collections.find(({ code }) => code === 'fx-oldies')?.cards).toBe(2);
    expect((await post('/songs/switch', { spotifyIds: ['AAAAAAAAAAAAAAAAAAAAA1'], switchedOn: true })).status).toBe(
      204,
    );
    expect((await list('?tab=off')).total).toBe(0);
  });

  it('takes a song switched off out of the running game, but not the song in play', async () => {
    await party.startGame(GUESTS);
    const { table } = startedGame(await party.game());
    const playing = table.turn.card.spotifyId;
    const [next] = table.deck.map(({ spotifyId }) => spotifyId);
    expect(table.deck).toHaveLength(1);

    await post('/songs/switch', { spotifyIds: [next], switchedOn: false });
    await post('/songs/switch', { spotifyIds: [playing], switchedOn: false });
    const after = startedGame(await party.game()).table;
    expect(after.deck.map(({ spotifyId }) => spotifyId)).not.toContain(next);
    expect(after.turn.card.spotifyId).toBe(playing);
    await post('/songs/switch', { spotifyIds: [next], switchedOn: true });
    expect(startedGame(await party.game()).table.deck.map(({ spotifyId }) => spotifyId)).not.toContain(next);
  });

  it('plays a preview on the speaker in the lobby, and refuses it during a game', async () => {
    expect((await post('/songs/AAAAAAAAAAAAAAAAAAAAA1/preview')).status).toBe(409);
    await party.loginToSpotify();
    await post('/music/speaker', { deviceId: 'sonos-salon' });
    expect((await post('/songs/AAAAAAAAAAAAAAAAAAAAA1/preview')).status).toBe(204);
    expect(music.calls.at(-1)).toEqual({
      action: 'play',
      deviceId: 'sonos-salon',
      trackUri: 'spotify:track:AAAAAAAAAAAAAAAAAAAAA1',
      positionMs: 0,
    });
    await party.join('Kasia');
    await party.join('Ola');
    await post('/collections', { picked: ['fx-oldies', 'fx-mixed'] });
    await post('/game/start');
    const before = music.calls.length;
    const refused = await post('/songs/AAAAAAAAAAAAAAAAAAAAA1/preview');
    expect(await errorOf(refused)).toEqual({ status: 400, error: 'already-started' });
    expect(music.calls).toHaveLength(before);
  });

  it('stops the preview on the speaker in the lobby, the Background music comes back, and refuses it during a game', async () => {
    await openTv();
    await party.loginToSpotify();
    await post('/music/speaker', { deviceId: 'sonos-salon' });
    const atStop = music.calls.length;
    expect((await post('/songs/preview/stop')).status).toBe(204);
    expect(music.calls.slice(atStop)).toEqual([
      { action: 'pause', deviceId: 'sonos-salon' },
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 25 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: expect.stringMatching(/^spotify:track:/), positionMs: 0 },
    ]);
    await party.join('Kasia');
    await party.join('Ola');
    await post('/collections', { picked: ['fx-oldies', 'fx-mixed'] });
    await post('/game/start');
    const before = music.calls.length;
    const refused = await post('/songs/preview/stop');
    expect(await errorOf(refused)).toEqual({ status: 400, error: 'already-started' });
    expect(music.calls).toHaveLength(before);
  });

  it('ends the preview at the game start, so the end of a short game plays the Background music', async () => {
    await openTv();
    await party.loginToSpotify();
    await post('/music/speaker', { deviceId: 'sonos-salon' });
    await party.join('Kasia');
    await party.join('Ola');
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
    await party.startGame(GUESTS);
    const { card } = startedGame(await party.game()).table.turn;
    const edit = await party.put(`/api/host/songs/${card.spotifyId}`, {
      title: 'Zupełnie Nowy Tytuł',
      artist: 'Nowy Zespół',
      year: card.year,
    });
    expect(edit.status).toBe(204);
    const after = startedGame(await party.game()).table.turn.card;
    expect(after).toMatchObject({ title: 'Zupełnie Nowy Tytuł', artist: 'Nowy Zespół' });
    expect(checkAnswer({ title: 'zupelnie nowy tytul', artist: 'Nowy Zespol' }, after).correct).toBe(true);
    expect(checkAnswer({ title: card.title, artist: card.artist }, after).correct).toBe(false);
  });

  describe('a save of a song whose Collections spell the title and the artist in different ways', () => {
    const MOON = 'AAAAAAAAAAAAAAAAAAAAA2';

    const shownIn = async (collection: string) => {
      const { items } = await list(`?collection=${collection}`);
      const { title, artist, year, collections } = items.find(({ spotifyId }) => spotifyId === MOON)!;

      return { title, artist, year, collection: collections[0] };
    };

    const storedEdits = async () => (await party.store.get('songEdits'))?.value ?? {};

    it.each([
      { collection: 'fx-oldies', title: 'The Whole of the Moon - 2004 Remaster', artist: 'The Waterboys' },
      { collection: 'fx-mixed', title: 'Whole of the Moon (other title)', artist: 'Waterboys' },
    ])('stores no Song edit without a change, from the list of $collection', async ({ collection, title, artist }) => {
      const shown = await shownIn(collection);
      expect(shown).toMatchObject({ title, artist });
      expect((await party.put(`/api/host/songs/${MOON}`, shown)).status).toBe(204);
      expect(await storedEdits()).toEqual({});
    });

    it.each([
      { name: 'all', code: 'all' },
      { name: 'picked', code: 'picked' },
      { name: '120 characters', code: 'x'.repeat(120) },
    ])('stores no Song edit without a change, from a Collection with the file name: $name', async ({ code }) => {
      const spelling = { title: 'Moon, whole', artist: 'Waterboys, The', year: 1985 };
      writeFileSync(
        path.join(dir, `${code}.csv`),
        `title,artist,year,spotify\n"Moon, whole","Waterboys, The",1985,https://open.spotify.com/track/${MOON}\n`,
      );
      expect((await party.put(`/api/host/songs/${MOON}`, { ...spelling, collection: code })).status).toBe(204);
      expect(await storedEdits()).toEqual({});
    });

    it('stores the title that the host typed, also when another Collection spells it so', async () => {
      const typed = { title: 'The Whole of the Moon - 2004 Remaster' };
      const save = { ...(await shownIn('fx-mixed')), ...typed };
      expect((await party.put(`/api/host/songs/${MOON}`, save)).status).toBe(204);
      expect(await storedEdits()).toEqual({ [MOON]: typed });
    });
  });

  describe('a saved year', () => {
    const KOMBI = 'BBBBBBBBBBBBBBBBBBBBB1';
    const KOMBI_SONG = { title: 'Słodkiego miłego życia', artist: 'Kombi' };
    const put = (route: string, body: object) => party.put(`/api/host/songs/${route}`, body);
    const file = (name: string): string => readFileSync(path.join(dir, name), 'utf8');
    const kombi = async () => (await list('?collection=all')).items.find(({ spotifyId }) => spotifyId === KOMBI);

    const startGame = () => party.startGame({ ...GUESTS, collections: ['fx-sunny'] });

    it('gives the new year to the card in play and to the coming deck, so the reveal and the hit check use it', async () => {
      await startGame();
      const { turn, deck } = startedGame(await party.game()).table;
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
          await put(`${coming!.spotifyId}/year`, {
            year: coming!.year + 2,
          })
        ).status,
      ).toBe(204);
      const after = startedGame(await party.game()).table;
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
      const { turn } = startedGame(await party.game()).table;
      const { spotifyId } = turn.card;
      const active = joinedPlayers.find(({ playerId }) => playerId === turn.playerId)!;
      const play = (action: string, body: object) => party.send(`/api/player/${action}`, body, active);
      expect((await put(`${spotifyId}/year`, { year: 1990 })).status).toBe(204);
      expect((await play('confirm', { position: 0 })).status).toBe(204);
      expect((await play('ask', { knows: true })).status).toBe(204);

      expect((await put(`${spotifyId}${route}`, { ...text, year: 1970 })).status).toBe(204);
      expect((await post('/game/undo', { move: 'ask-yes', depth: 1 })).status).toBe(204);

      const after = startedGame(await party.game()).table.turn;
      expect(after).toMatchObject({ ask: 'open' });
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
      expect((await put(`${KOMBI}/year`, { year: 1984 })).status).toBe(204);
      expect(file('fx-mixed.csv')).toContain(`,1984,https://open.spotify.com/track/${KOMBI},confirmed`);
      expect(await kombi()).toMatchObject({ year: 1984, source: 'confirmed' });
    });

    it('changes the year in every file of the song, also in a file with the old year_source column', async () => {
      const link = 'https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAA1';
      writeFileSync(
        path.join(dir, 'fx-oldies.csv'),
        `card,artist,title,year,year_source,spotify\n1,Jim Croce,Leroy Brown,1973,card,${link}\n`,
      );
      expect((await put('AAAAAAAAAAAAAAAAAAAAA1/year', { year: 1974 })).status).toBe(204);
      expect(file('fx-oldies.csv')).toContain(`,1974,card,${link},confirmed`);
      expect(file('fx-sunny.csv')).toContain(`,1974,${link},confirmed`);
      const changed = (await list()).items.find(({ spotifyId }) => spotifyId === 'AAAAAAAAAAAAAAAAAAAAA1');
      expect(changed).toMatchObject({ year: 1974, source: 'confirmed' });
    });

    it('refuses a bad year and an unknown song', async () => {
      expect((await put(`${KOMBI}/year`, { year: 1899 })).status).toBe(400);
      expect((await put('NOPE/year', { year: 2000 })).status).toBe(404);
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
        const refused = await put(`${KOMBI}/year`, { year: 1983 });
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

      const refused = await put('AAAAAAAAAAAAAAAAAAAAA1/year', body);
      expect([refused.status, await refused.json()]).toEqual([409, { error: 'collections-read-only' }]);
      expect(file('fx-oldies.csv')).toBe(oldies);
      expect(file('fx-sunny.csv')).toContain(`,1973,${link}\n`);
      expect(readdirSync(dir).sort()).toEqual(names);

      expect((await put('AAAAAAAAAAAAAAAAAAAAA1/year', body)).status).toBe(204);
      expect(file('fx-oldies.csv')).toContain(`,1974,${link},confirmed`);
      expect(file('fx-sunny.csv')).toContain(`,1974,${link},confirmed`);
    });

    it('keeps the year when a text save fails after it, and a retry finishes the save', async () => {
      const { put: realPut } = party.store;
      const failing = jest.spyOn(party.store, 'put').mockImplementation((key, ...rest) => {
        if (key === 'songEdits') {
          return Promise.reject(new Error('disk full'));
        }

        return realPut.call(party.store, key, ...rest);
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
  let party: Awaited<ReturnType<typeof startLinkOnlyApp>>;

  beforeEach(async () => {
    party = await startLinkOnlyApp();
    await party.startGame(LINK_ONLY_GUESTS);
  });
  afterEach(() => party.stop());

  const kept = async (key: string) => (await party.store.get<Record<string, unknown>>(key))?.value ?? {};
  const links = (): string => readFileSync(path.join(party.dir, 'links.csv'), 'utf8');
  const shownCard = async (): Promise<Card> => (await party.game()).players[0]!.timeline[0]!;
  const put = (card: Card, body: Partial<Card>) => party.put(`/api/host/songs/${card.spotifyId}`, { ...card, ...body });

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

  it.each([
    { name: 'the Collection of the list', fullFile: 'full.csv', collection: 'links' },
    { name: 'no Collection, and the one with only links is the first', fullFile: 'songs.csv', collection: undefined },
  ])('writes nothing when the game with the Spotify text is gone: $name', async ({ fullFile, collection }) => {
    const { spotifyId } = await shownCard();
    const full = path.join(party.dir, fullFile);
    const csv = `title,artist,year,spotify\nCSV title,CSV artist,1984,https://open.spotify.com/track/${spotifyId}\n`;
    writeFileSync(full, csv);
    const before = links();
    const res = await fetch(`${party.url}/api/host/songs?collection=links`);
    const shown = ((await res.json()) as SongsPage).items.find((song) => song.spotifyId === spotifyId)!;
    expect(shown.title).not.toBe('CSV title');
    expect((await party.send('/api/host/game/end-game')).status).toBe(204);

    const { title, artist, year } = shown;
    const refused = await party.put(`/api/host/songs/${spotifyId}`, { title, artist, year, collection });
    expect(await errorOf(refused)).toEqual({ status: 404, error: 'song-unknown' });
    expect(await kept('songEdits')).toEqual({});
    expect({ full: readFileSync(full, 'utf8'), links: links() }).toEqual({ full: csv, links: before });
  });

  it('does not write the Spotify year when the host saves it unchanged', async () => {
    const before = links();
    expect((await put(await shownCard(), {})).status).toBe(204);
    expect(links()).toBe(before);
  });
});
