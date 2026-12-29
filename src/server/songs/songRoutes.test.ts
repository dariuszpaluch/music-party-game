import { once } from 'events';
import express from 'express';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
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
        expect(items.map(({ songId }) => songId)).toEqual(['song-1', 'song-3']);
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
    expect(both.items.find(({ songId }) => songId === 'AAAAAAAAAAAAAAAAAAAAA2')).toMatchObject({
      year: 1985,
      source: 'csv',
    });
    expect(both.items.find(({ songId }) => songId === 'BBBBBBBBBBBBBBBBBBBBB1')).toMatchObject({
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
    expect(first.items.map(({ songId }) => songId)).toEqual(all.items.slice(0, 5).map(({ songId }) => songId));
    expect(all.items).toHaveLength(13);
    expect((await fetch(`${party.url}/api/host/songs?limit=0`)).status).toBe(400);
  });

  it('gives the edited song also when the search or the tab leaves it out', async () => {
    const id = 'AAAAAAAAAAAAAAAAAAAAA1';
    const page = await list(`?q=yes&tab=unsure&edited=${id}`);
    expect(page.items).toEqual([]);
    expect(page.edited).toMatchObject({ songId: id, year: 1973 });
    expect(await list()).not.toHaveProperty('edited');
  });

  it('switches many songs off and on at once', async () => {
    const ids = ['AAAAAAAAAAAAAAAAAAAAA1', 'AAAAAAAAAAAAAAAAAAAAA2'];
    expect((await post('/songs/switch', { songIds: ids, switchedOn: false })).status).toBe(204);
    expect((await list('?tab=off')).items.map(({ songId }) => songId).sort()).toEqual(ids);
    expect((await post('/songs/switch', { songIds: ids, switchedOn: true })).status).toBe(204);
    expect((await list('?tab=off')).total).toBe(0);
    expect((await post('/songs/switch', { songIds: ['not an id'], switchedOn: true })).status).toBe(400);
    expect((await post('/songs/switch', { songIds: ids })).status).toBe(400);
  });

  it('switches a song off and on, also twice, and the tabs follow', async () => {
    expect((await post('/songs/switch', { songIds: ['AAAAAAAAAAAAAAAAAAAAA1'], switchedOn: false })).status).toBe(204);
    expect((await post('/songs/switch', { songIds: ['AAAAAAAAAAAAAAAAAAAAA1'], switchedOn: false })).status).toBe(204);
    const off = await list('?tab=off');
    expect(off.items.map(({ songId }) => songId)).toEqual(['AAAAAAAAAAAAAAAAAAAAA1']);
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
    expect((await post('/songs/switch', { songIds: ['AAAAAAAAAAAAAAAAAAAAA1'], switchedOn: true })).status).toBe(204);
    expect((await list('?tab=off')).total).toBe(0);
  });

  it('takes a song switched off out of the running game, but not the song in play', async () => {
    await party.startGame(GUESTS);
    const { table } = startedGame(await party.game());
    const playing = table.turn.card.songId;
    const [next] = table.deck.map(({ songId }) => songId);
    expect(table.deck).toHaveLength(1);

    await post('/songs/switch', { songIds: [next], switchedOn: false });
    await post('/songs/switch', { songIds: [playing], switchedOn: false });
    const after = startedGame(await party.game()).table;
    expect(after.deck.map(({ songId }) => songId)).not.toContain(next);
    expect(after.turn.card.songId).toBe(playing);
    await post('/songs/switch', { songIds: [next], switchedOn: true });
    expect(startedGame(await party.game()).table.deck.map(({ songId }) => songId)).not.toContain(next);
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
    const edit = await party.put(`/api/host/songs/${card.songId}`, {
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
      const { title, artist, year, collections } = items.find(({ songId }) => songId === MOON)!;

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
    const kombi = async () => (await list('?collection=all')).items.find(({ songId }) => songId === KOMBI);

    const startGame = () => party.startGame({ ...GUESTS, collections: ['fx-sunny'] });

    it('gives the new year to the card in play and to the coming deck, so the reveal and the hit check use it', async () => {
      await startGame();
      const { turn, deck } = startedGame(await party.game()).table;
      const [coming] = deck;
      expect(
        (
          await put(turn.card.songId, {
            ...turn.card,
            year: turn.card.year + 1,
          })
        ).status,
      ).toBe(204);
      expect(
        (
          await put(`${coming!.songId}/year`, {
            year: coming!.year + 2,
          })
        ).status,
      ).toBe(204);
      const after = startedGame(await party.game()).table;
      expect(after.turn.card.year).toBe(turn.card.year + 1);
      expect(after.deck[0]!.year).toBe(coming!.year + 2);
      expect(file('fx-sunny.csv')).toContain(
        `,${turn.card.year + 1},https://open.spotify.com/track/${turn.card.songId},confirmed`,
      );
    });

    it.each([
      { editor: 'the song editor', route: '', text: { title: 'New Title', artist: 'New Band' } },
      { editor: 'the year buttons', route: '/year', text: {} },
    ])('keeps the edit of the song in play after an Undo of the Ask step: $editor', async ({ route, text }) => {
      const joinedPlayers = await startGame();
      const { turn } = startedGame(await party.game()).table;
      const { songId } = turn.card;
      const active = joinedPlayers.find(({ playerId }) => playerId === turn.playerId)!;
      const play = (action: string, body: object) => party.send(`/api/player/${action}`, body, active);
      expect((await put(`${songId}/year`, { year: 1990 })).status).toBe(204);
      expect((await play('confirm', { position: 0 })).status).toBe(204);
      expect((await play('ask', { knows: true })).status).toBe(204);

      expect((await put(`${songId}${route}`, { ...text, year: 1970 })).status).toBe(204);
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
      const changed = (await list()).items.find(({ songId }) => songId === 'AAAAAAAAAAAAAAAAAAAAA1');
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
  const put = (card: Card, body: Partial<Card>) => party.put(`/api/host/songs/${card.songId}`, { ...card, ...body });

  it('writes only the year into the file when the host fixes only the year, not the Spotify title and artist', async () => {
    const card = await shownCard();
    expect((await put(card, { year: card.year + 1 })).status).toBe(204);
    expect(await kept('songEdits')).toEqual({});
    expect(links()).toContain(`https://open.spotify.com/track/${card.songId},${card.year + 1},confirmed\n`);
    expect(links()).not.toContain(card.title);
  });

  it('keeps only the text the host changed', async () => {
    const card = await shownCard();
    await put(card, { title: 'Moja nazwa' });
    expect(await kept('songEdits')).toEqual({ [card.songId]: { title: 'Moja nazwa' } });
    await put(card, { title: 'Moja nazwa', artist: 'Mój zespół' });
    expect(await kept('songEdits')).toEqual({ [card.songId]: { title: 'Moja nazwa', artist: 'Mój zespół' } });
  });

  it.each([
    { name: 'the Collection of the list', fullFile: 'full.csv', collection: 'links' },
    { name: 'no Collection, and the one with only links is the first', fullFile: 'songs.csv', collection: undefined },
  ])('writes nothing when the game with the Spotify text is gone: $name', async ({ fullFile, collection }) => {
    const { songId } = await shownCard();
    const full = path.join(party.dir, fullFile);
    const csv = `title,artist,year,spotify\nCSV title,CSV artist,1984,https://open.spotify.com/track/${songId}\n`;
    writeFileSync(full, csv);
    const before = links();
    const res = await fetch(`${party.url}/api/host/songs?collection=links`);
    const shown = ((await res.json()) as SongsPage).items.find((song) => song.songId === songId)!;
    expect(shown.title).not.toBe('CSV title');
    expect((await party.send('/api/host/game/end-game')).status).toBe(204);

    const { title, artist, year } = shown;
    const refused = await party.put(`/api/host/songs/${songId}`, { title, artist, year, collection });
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

describe('a Collection with Song files', () => {
  const HEAD = 'artist,title,year,spotify,file';
  const ONLY_FILE = 'Zespół,Plik,1984,,"polskie\\pi\u0119\u0107, sze\u015b\u0107.mp3"';
  const OTHERS = [1970, 1975, 1980, 1985].map((year) => `Band,Song ${year},${year},,rock/${year}.mp3`);
  let dir: string;
  let csv: string;
  let party: TestParty | undefined;

  const startParty = async (options: Parameters<typeof startTestParty>[0] = {}): Promise<TestParty> => {
    party = await startTestParty({ collectionsDir: dir, musicDir: path.join(dir, 'music'), stealMs: 0, ...options });

    return party;
  };

  const list = async ({ url }: TestParty): Promise<SongsPage> =>
    (await (await fetch(`${url}/api/host/songs`)).json()) as SongsPage;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'song-files-'));
    csv = path.join(dir, 'files.csv');
    writeFileSync(csv, `${HEAD}\n${ONLY_FILE}\n`);
  });
  afterEach(async () => {
    await party?.stop();
    party = undefined;
    rmSync(dir, { recursive: true });
  });

  it('lists a Song with only a file, without its path, and the host edits it, switches it off and confirms its year', async () => {
    const running = await startParty();
    const [song] = (await list(running)).items;
    expect(song).toMatchObject({ title: 'Plik', artist: 'Zespół', year: 1984, switchedOn: true });
    expect(JSON.stringify(song)).not.toContain('.mp3');

    const edit = { title: 'Nowy', artist: 'Zespół', year: 1983 };
    expect((await running.put(`/api/host/songs/${song.songId}`, edit)).status).toBe(204);
    const off = { songIds: [song.songId], switchedOn: false };
    expect((await running.send('/api/host/songs/switch', off)).status).toBe(204);

    expect((await list(running)).items).toMatchObject([{ ...edit, source: 'confirmed', switchedOn: false }]);
    expect(readFileSync(csv, 'utf8')).toBe(`${HEAD},status\n${ONLY_FILE.replace('1984', '1983')},confirmed\n`);
  });

  it('skips the row without a folder with Song files', async () => {
    const running = await startParty({ musicDir: undefined });
    expect((await list(running)).items).toEqual([]);
    const status = (await (await fetch(`${running.url}/api/host/collections`)).json()) as CollectionPickStatus;
    expect(status).toMatchObject({ deckSize: 0, skipped: 1 });
  });

  it('plays no preview of it while no TV is open, and says so', async () => {
    const music = createFakeMusic();
    const running = await startParty({ music });
    await running.readyToStart({ players: [], collections: ['files'] });
    const [song] = (await list(running)).items;

    const refused = await running.send(`/api/host/songs/${song.songId}/preview`);
    expect(await errorOf(refused)).toEqual({ status: 409, error: 'no-screen' });
    const unknown = await running.send('/api/host/songs/NOSUCHSONG/preview');
    expect(await errorOf(unknown)).toEqual({ status: 404, error: 'song-unknown' });
    expect(music.calls.filter(({ action }) => action === 'play')).toEqual([]);
  });

  it('lists a Song with data only in its tags after a screen has shown it, and says where the year is from', async () => {
    const files = [1970, 1975, 1980, 1985].map((year) => `rock/${year}.mp3`);
    mkdirSync(path.join(dir, 'music/rock'), { recursive: true });
    files.forEach((file) => writeFileSync(path.join(dir, 'music', file), 'made-up audio'));
    writeFileSync(csv, `file\n${files.join('\n')}\n`);
    const music = createFakeMusic();
    const songData = jest.fn(music.track);
    music.track = songData;
    const running = await startParty({
      music,
      readTags: async (file) => ({ title: 'Tag title', artist: 'Tag artist', year: Number(path.parse(file).name) }),
    });
    expect((await list(running)).items).toEqual([]);

    await running.startGame({ players: ['Kasia'], collections: ['files'] });
    await running.whenDeckIdle();
    const { songId, year } = (await running.game()).players[0]!.timeline[0]!;
    expect((await list(running)).items).toMatchObject([
      { songId, title: 'Tag title', artist: 'Tag artist', year, source: 'tags', unsure: false, isChecked: false },
    ]);
    expect(songData).not.toHaveBeenCalled();
    expect(readFileSync(csv, 'utf8')).toBe(`file\n${files.join('\n')}\n`);

    expect((await running.put(`/api/host/songs/${songId}/year`, { year })).status).toBe(204);
    expect((await list(running)).items).toMatchObject([{ songId, year, source: 'confirmed' }]);
  });

  it('sends Spotify no request about its Songs in a game', async () => {
    writeFileSync(csv, `${HEAD}\n${[ONLY_FILE, ',,,,rock/no-data.mp3', ...OTHERS].join('\n')}\n`);
    const music = createFakeMusic();
    const songData = jest.fn(music.track);
    music.track = songData;
    const covers = jest.fn(async () => null);
    const running = await startParty({ music, covers });
    await running.startGame({ players: ['Kasia'], collections: ['files'] });

    expect((await running.game()).phase).toBe('playing');
    expect(JSON.stringify(await running.tvView())).not.toContain('.mp3');
    expect(songData).not.toHaveBeenCalled();
    expect(covers).not.toHaveBeenCalled();
    expect(music.calls.filter(({ action }) => action === 'play')).toEqual([]);
  });
});
