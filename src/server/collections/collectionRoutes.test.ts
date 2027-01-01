import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import type { CollectionPickStatus } from '../../shared/collections';
import type { JoinedPlayer } from '../../shared/game';
import { KvDocument, KvStore } from '../core';
import { drawnCards } from '../game/cardsInPlay';
import { createFakeMusic } from '../music/fakeMusic';
import { startedGame } from '../testing/gameFixtures';
import { LINK_ONLY_GUESTS, LINK_ONLY_IDS, startLinkOnlyApp } from '../testing/linkOnlyApp';
import { errorOf, nextEventLoopTurn, startTestParty, type TestParty } from '../testing/testParty';
import { createCollections } from './collectionRoutes';

const FIXTURES = path.join(__dirname, 'fixtures');

describe('collection routes (host settings, fixture collections)', () => {
  let party: TestParty;

  const start = async (collectionsDir: string): Promise<void> => {
    party = await startTestParty({ collectionsDir });
  };

  const host = (method: string, body?: unknown) =>
    fetch(`${party.url}/api/host/collections`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  afterEach(() => party.stop());

  it('lists the collections of the folder with counts; uses the first one until the host chooses', async () => {
    await start(FIXTURES);
    const status = (await (await host('GET')).json()) as CollectionPickStatus;
    expect(status.folderFound).toBe(true);
    expect(status.collections).toEqual(
      [
        { code: 'fx-oldies', name: 'Oldies', color: '#FFD23F', icon: 'vinyl', cards: 3, skipped: 2 },
        {
          code: 'fx-mixed',
          name: 'Mixed',
          color: '#DBC8A6',
          icon: 'vinyl',
          cards: 2,
          skipped: 2,
        },
        { code: 'fx-sunny', name: 'Sunny Days', color: '#FFA43A', icon: 'sun', cards: 10, skipped: 0 },
      ].map((collection) => ({ ...collection, allYearsConfirmed: false, available: true, broken: false })),
    );
    expect(status).toMatchObject({ picked: ['fx-oldies'], deckSize: 3, skipped: 2 });
    expect((await host('POST', { code: 'sim-big-1', isChosen: true })).status).toBe(400);
  });

  it('saves the chosen collections, counts each song once and saves an empty choice', async () => {
    await start(FIXTURES);
    await host('POST', { code: 'fx-mixed', isChosen: true });
    const saved = await host('POST', { code: 'fx-sunny', isChosen: true });
    expect(await saved.json()).toMatchObject({
      picked: ['fx-oldies', 'fx-mixed', 'fx-sunny'],
      deckSize: 13,
      skipped: 4,
    });
    expect(await (await host('GET')).json()).toMatchObject({ deckSize: 13 });

    for (const code of ['fx-oldies', 'fx-mixed', 'fx-sunny']) {
      await host('POST', { code, isChosen: false });
    }

    expect(await (await host('GET')).json()).toMatchObject({ picked: [], deckSize: 0 });
  });

  it('keeps both choices of two screens that did not see each other', async () => {
    await start(FIXTURES);

    await Promise.all(['fx-mixed', 'fx-sunny'].map((code) => host('POST', { code, isChosen: true })));

    const { picked } = (await (await host('GET')).json()) as CollectionPickStatus;
    expect([...picked].sort()).toEqual(['fx-mixed', 'fx-oldies', 'fx-sunny']);
  });

  it('changes nothing when a Collection is already as the host wants it', async () => {
    await start(FIXTURES);

    await host('POST', { code: 'fx-oldies', isChosen: true });
    await host('POST', { code: 'fx-sunny', isChosen: false });

    expect(await (await host('GET')).json()).toMatchObject({ picked: ['fx-oldies'] });
  });

  it('starts without the folder and says so', async () => {
    await start(path.join(FIXTURES, 'missing'));
    const status = (await (await host('GET')).json()) as CollectionPickStatus;
    expect(status).toMatchObject({ folderFound: false, picked: [], deckSize: 0 });
    expect(status.collections.every((collection) => !collection.available)).toBe(true);
    expect((await host('POST', { code: 'fx-oldies', isChosen: true })).status).toBe(400);
  });

  it('answers with the collection marked broken when one file is malformed, not with a 500', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'collections-'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      writeFileSync(path.join(dir, 'fx-oldies.csv'), 'artist,title,year,spotify\n"A,B\n');
      await start(dir);
      const res = await host('GET');
      expect(res.status).toBe(200);
      const status = (await res.json()) as CollectionPickStatus;
      expect(status.collections[0]).toMatchObject({ code: 'fx-oldies', available: false, broken: true });
    } finally {
      error.mockRestore();
      rmSync(dir, { recursive: true });
    }
  });
});

describe('the Collections of the Phone host', () => {
  const COLLECTIONS = '/api/player/phone-host/collections';
  const SUNNY = { code: 'fx-sunny', isChosen: true };
  const NOT_PHONE_HOST = { status: 400, error: 'not-phone-host' };
  let party: TestParty;
  let kasia: JoinedPlayer;
  let ola: JoinedPlayer;

  const choosePhoneHost = (phoneHost: string | null) => party.send('/api/host/game/settings', { phoneHost });
  const readAs = (player?: JoinedPlayer) =>
    fetch(`${party.url}${COLLECTIONS}`, { headers: player ? { 'X-Player-Key': player.playerKey } : {} });
  const onTv = async () => (await fetch(`${party.url}/api/host/collections`)).json() as Promise<CollectionPickStatus>;

  beforeEach(async () => {
    party = await startTestParty({ collectionsDir: FIXTURES });
    kasia = await party.join('Kasia');
    ola = await party.join('Ola');
    await choosePhoneHost(kasia.playerId);
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await party.stop();
  });

  const expectedStatus = (picked: string[], deckSize: number) => ({
    folderFound: true,
    collections: [
      { code: 'fx-oldies', name: 'Oldies', color: '#FFD23F', icon: 'vinyl', cards: 3 },
      { code: 'fx-mixed', name: 'Mixed', color: '#DBC8A6', icon: 'vinyl', cards: 2 },
      { code: 'fx-sunny', name: 'Sunny Days', color: '#FFA43A', icon: 'sun', cards: 10 },
    ].map((collection) => ({ ...collection, available: true, broken: false })),
    picked,
    deckSize,
    isSpotifyNeeded: true,
  });

  it('reads and chooses them, with nothing about the years or the Songs in the answers', async () => {
    expect(await (await readAs(kasia)).json()).toEqual(expectedStatus(['fx-oldies'], 3));

    const answer = await party.send(COLLECTIONS, SUNNY, kasia);

    expect(await answer.json()).toEqual(expectedStatus(['fx-oldies', 'fx-sunny'], 12));
    expect((await onTv()).picked).toEqual(['fx-oldies', 'fx-sunny']);
  });

  it.each(['/songs', '/songs/switched-off-count', '/years'])('keeps %s closed', async (path) => {
    const res = await fetch(`${party.url}/api/player/phone-host${path}`, {
      headers: { 'X-Player-Key': kasia.playerKey },
    });

    expect(await errorOf(res)).toEqual({ status: 404, error: 'not-found' });
  });

  it('refuses a Collection that is not there, and keeps the choice', async () => {
    expect(await errorOf(await party.send(COLLECTIONS, { code: 'missing', isChosen: true }, kasia))).toEqual({
      status: 400,
      error: 'collection-missing',
    });
    expect((await onTv()).picked).toEqual(['fx-oldies']);
  });

  it('refuses the read and the choice to any other Player key, before it reads the body', async () => {
    const expectRefused = async (player?: JoinedPlayer): Promise<void> => {
      expect(await errorOf(await readAs(player))).toEqual(NOT_PHONE_HOST);
      expect(await errorOf(await party.send(COLLECTIONS, { not: 'a valid body' }, player))).toEqual(NOT_PHONE_HOST);
    };

    await expectRefused(ola);
    await expectRefused();
    await choosePhoneHost(null);
    await expectRefused(kasia);
    await choosePhoneHost(ola.playerId);
    await party.remove(`/api/host/players/${ola.playerId}`);
    await expectRefused(ola);
    expect((await onTv()).picked).toEqual(['fx-oldies']);
  });

  it('refuses the choice when the Phone host changes in flight', async () => {
    const readGame = KvDocument.prototype.get;
    jest.spyOn(KvDocument.prototype, 'get').mockImplementationOnce(async function (this: KvDocument<unknown>) {
      const stateBeforeTheChange = await readGame.call(this);
      await choosePhoneHost(null);

      return stateBeforeTheChange;
    });

    expect(await errorOf(await party.send(COLLECTIONS, SUNNY, kasia))).toEqual(NOT_PHONE_HOST);
    expect((await onTv()).picked).toEqual(['fx-oldies']);
  });
});

describe('a change of the picked Collections when the game already has its Songs', () => {
  const SKIP = '/api/player/skip';
  let party: TestParty;
  let release: () => void;

  beforeEach(async () => {
    const gate = new Promise<void>((resolve) => (release = resolve));
    party = await startLinkOnlyApp({ music: createFakeMusic({ trackGate: () => gate }) });
  });
  afterEach(async () => {
    release();
    await party.stop();
  });

  const isLoading = async (): Promise<boolean> => {
    const res = await fetch(`${party.url}/api/host/game/loading`);

    return ((await res.json()) as { progress: unknown }).progress !== null;
  };

  const songsAfterSkip = async (players: JoinedPlayer[]): Promise<string[]> => {
    const { table } = startedGame(await party.game());
    const active = players.find(({ playerId }) => playerId === table.turn.playerId);
    expect((await party.send(SKIP, {}, active)).status).toBe(204);
    await party.whenDeckIdle();
    const game = startedGame(await party.game());

    return [...[...drawnCards(game), ...game.table.deck].map(({ songId }) => songId), ...game.table.upcoming].sort();
  };

  it('keeps every Song of the game when it comes while the Cards load', async () => {
    const players = await party.readyToStart(LINK_ONLY_GUESTS);
    const started = party.start();

    while (!(await isLoading())) {
      await nextEventLoopTurn();
    }

    expect(await party.chooseCollections([])).toMatchObject({ picked: [], deckSize: 0 });
    release();

    expect((await started).status).toBe(204);
    expect(await songsAfterSkip(players)).toEqual(LINK_ONLY_IDS);
  });

  it('keeps every Song of a running game', async () => {
    release();
    const players = await party.startGame(LINK_ONLY_GUESTS);
    expect(await party.chooseCollections([])).toMatchObject({ picked: [], deckSize: 0 });

    expect(await songsAfterSkip(players)).toEqual(LINK_ONLY_IDS);
  });
});

describe('allYearsConfirmed of a Collection', () => {
  const CONFIRMED = 'Queen,One,1980,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAA1,confirmed';
  const AUTO_CONFIRMED = 'Queen,Two,1981,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAA2,auto-confirmed';
  const TO_CONFIRM = 'Queen,Three,1982,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAA3,to-confirm';
  const NOT_CHECKED = 'Queen,Three,1982,https://open.spotify.com/track/AAAAAAAAAAAAAAAAAAAAA3,';

  it.each([
    ['every year is confirmed', [CONFIRMED, AUTO_CONFIRMED], [], true],
    ['one year is unsure', [CONFIRMED, TO_CONFIRM], [], false],
    ['one year is not checked', [CONFIRMED, NOT_CHECKED], [], false],
    ['the only year not checked is of a Switched-off song', [CONFIRMED, NOT_CHECKED], ['AAAAAAAAAAAAAAAAAAAAA3'], true],
    ['every song is switched off', [CONFIRMED], ['AAAAAAAAAAAAAAAAAAAAA1'], false],
  ])('when %s', async (_name, rows, songIds, expected) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'collections-'));
    writeFileSync(path.join(dir, 'rock.csv'), ['artist,title,year,spotify,status', ...rows].join('\n'));
    const party = await startTestParty({ collectionsDir: dir });

    try {
      await fetch(`${party.url}/api/host/songs/switch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ songIds, switchedOn: false }),
      });
      const status = (await (await fetch(`${party.url}/api/host/collections`)).json()) as CollectionPickStatus;

      expect(status.collections[0].allYearsConfirmed).toBe(expected);
    } finally {
      await party.stop();
      rmSync(dir, { recursive: true });
    }
  });
});

describe('createCollections with a choice saved under an old code', () => {
  it('reads the old code (file name up to the first -) as the whole file name', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'collections-'));

    try {
      writeFileSync(path.join(dir, 'my-rock.csv'), readFileSync(path.join(FIXTURES, 'fx-mixed.csv')));
      const store = new KvStore(':memory:');
      await new KvDocument(store, 'collections', {
        schema: { parse: (raw: unknown) => raw },
        defaults: () => null,
      }).set({ picked: ['my'] });
      const collections = createCollections({
        store,
        dir,
        switchedOff: async () => [],
        edits: async () => ({}),
        chances: async () => () => 1,
      });
      expect((await collections.catalog()).picked).toEqual(['my-rock']);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});

describe('createCollections with a choice saved under the old kv key', () => {
  const collectionsOf = (store: KvStore) =>
    createCollections({
      store,
      dir: FIXTURES,
      switchedOff: async () => [],
      edits: async () => ({}),
      chances: async () => () => 1,
    });

  it('reads the choice saved under the old key `decks`', async () => {
    const store = new KvStore(':memory:');
    await store.put('decks', { picked: ['fx-mixed'] });

    expect((await collectionsOf(store).catalog()).picked).toEqual(['fx-mixed']);
  });
});

describe('switchedOnSongs', () => {
  it('has the Songs of every Collection, with the title and the artist of a picked one, and no Switched-off song', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'collections-'));

    try {
      const files = {
        'a.csv': [
          'First,X,1990,https://open.spotify.com/track/A01',
          'Only here,X,1991,https://open.spotify.com/track/A02',
          'Off,X,1992,https://open.spotify.com/track/A03',
        ],
        'b.csv': ['Second,Y,1990,https://open.spotify.com/track/A01'],
      };
      Object.entries(files).forEach(([file, rows]) =>
        writeFileSync(path.join(dir, file), ['title,artist,year,spotify', ...rows].join('\n')),
      );
      const store = new KvStore(':memory:');
      await store.put('collections', { picked: ['b'] });
      const { switchedOnSongs } = createCollections({
        store,
        dir,
        switchedOff: async () => ['A03'],
        edits: async () => ({}),
        chances: async () => () => 1,
      });
      const songs = (await switchedOnSongs()).map(({ songId, title, artist }) => ({ songId, title, artist }));

      expect(songs.sort((first, second) => first.songId.localeCompare(second.songId))).toEqual([
        { songId: 'A01', title: 'Second', artist: 'Y' },
        { songId: 'A02', title: 'Only here', artist: 'X' },
      ]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});

describe('createCollections with the host edits', () => {
  const edited = createCollections({
    store: new KvStore(':memory:'),
    dir: FIXTURES,
    switchedOff: async () => [],
    edits: async () => ({ AAAAAAAAAAAAAAAAAAAAA1: { title: 'Edited Title', artist: 'Edited Artist' } }),
    chances: async () => () => 1,
  });
  const EDITED = {
    songId: 'AAAAAAAAAAAAAAAAAAAAA1',
    title: 'Edited Title',
    artist: 'Edited Artist',
    year: 1973,
  };

  it('current() returns the edited title and artist', async () => {
    const { collections } = await edited.catalog();
    const row = collections.flatMap(({ rows }) => rows).find(({ songId }) => songId === EDITED.songId);
    expect(row).toMatchObject({ title: EDITED.title, artist: EDITED.artist });
  });

  it('the game deck has the edited text and the year of the file', async () => {
    const { cards } = await edited.buildGameDeck(() => 0);
    expect(cards.find(({ songId }) => songId === EDITED.songId)).toMatchObject(EDITED);
  });
});
