import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

import type { DecksStatus } from '../../shared/decks';
import { createApp, stopApp } from '../app';
import { KvDocument, KvStore } from '../core';
import { createDecks } from './deckRoutes';

const FIXTURES = path.join(__dirname, 'fixtures');

describe('deck routes (host settings, fixture editions)', () => {
  let app: ReturnType<typeof createApp>;
  let server: Server;
  let url: string;

  const start = async (decksDir: string): Promise<void> => {
    app = createApp({
      store: new KvStore(':memory:'),
      rootDir: path.join(__dirname, '../..'),
      version: 'test',
      pageAssets: () => ({ js: '/x.js', css: [] }),
      decksDir,
    });
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };
  const host = (method: string, body?: unknown) =>
    fetch(`${url}/api/host/decks`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  afterEach(async () => {
    stopApp(app);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it('lists the editions of the folder with counts; picks the first one until the host chooses', async () => {
    await start(FIXTURES);
    const status = (await (await host('GET')).json()) as DecksStatus;
    expect(status.folderFound).toBe(true);
    expect(status.editions).toEqual([
      ...[
        { code: 'aaae0001', name: 'Original', color: '#FFD23F', icon: 'vinyl', printed: true, cards: 3, skipped: 2 },
        {
          code: 'aaae0002',
          name: 'Original 2nd edition',
          color: '#DBC8A6',
          icon: 'vinyl',
          printed: false,
          cards: 2,
          skipped: 2,
        },
        { code: 'aaae0004', name: 'Summer Party', color: '#FFA43A', icon: 'sun', printed: true, cards: 10, skipped: 0 },
      ].map((edition) => ({ ...edition, available: true, broken: false })),
    ]);
    expect(status).toMatchObject({ picked: ['aaae0001'], deckSize: 3, skipped: 2 });
    expect((await host('POST', { picked: ['aaae0008'] })).status).toBe(400);
  });

  it('saves the pick, counts each track once and saves an empty pick', async () => {
    await start(FIXTURES);
    const saved = await host('POST', { picked: ['aaae0001', 'aaae0002', 'aaae0004'] });
    expect(await saved.json()).toMatchObject({
      picked: ['aaae0001', 'aaae0002', 'aaae0004'],
      deckSize: 13,
      skipped: 4,
    });
    expect(await (await host('GET')).json()).toMatchObject({ deckSize: 13 });
    // An empty pick is saved; the game start refuses the empty deck
    expect(await (await host('POST', { picked: [] })).json()).toMatchObject({ picked: [], deckSize: 0 });
    expect(await (await host('GET')).json()).toMatchObject({ picked: [] });
  });

  it('starts without the folder and says so', async () => {
    await start(path.join(FIXTURES, 'missing'));
    const status = (await (await host('GET')).json()) as DecksStatus;
    expect(status).toMatchObject({ folderFound: false, picked: [], deckSize: 0 });
    expect(status.editions.every((edition) => !edition.available)).toBe(true);
    expect((await host('POST', { picked: ['aaae0001'] })).status).toBe(400);
  });

  it('answers with the edition marked broken when one file is malformed, not with a 500', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'decks-'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      writeFileSync(path.join(dir, 'aaae0001.csv'), 'card,artist,title,year,year_source,spotify\n1,"A,B\n');
      await start(dir);
      const res = await host('GET');
      expect(res.status).toBe(200);
      const status = (await res.json()) as DecksStatus;
      expect(status.editions[0]).toMatchObject({ code: 'aaae0001', available: false, broken: true });
    } finally {
      error.mockRestore();
      rmSync(dir, { recursive: true });
    }
  });
});

describe('createDecks with a pick saved under an old code', () => {
  it('reads the old code (file name up to the first -) as the whole file name', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'decks-'));
    try {
      writeFileSync(path.join(dir, 'my-rock.csv'), readFileSync(path.join(FIXTURES, 'aaae0002.csv')));
      const store = new KvStore(':memory:');
      await new KvDocument(store, 'decks', { parse: (raw: unknown) => raw }, () => null).set({ picked: ['my'] });
      const decks = createDecks({
        store,
        dir,
        years: async () => ({}),
        disabled: async () => [],
        edits: async () => ({}),
      });
      expect((await decks.catalog()).picked).toEqual(['my-rock']);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});

describe('createDecks with the host edits', () => {
  const edited = createDecks({
    store: new KvStore(':memory:'),
    dir: FIXTURES,
    years: async () => ({ AAAAAAAAAAAAAAAAAAAAA1: { csvYear: 1973, year: 1975, status: 'fixed' } }),
    disabled: async () => [],
    edits: async () => ({ AAAAAAAAAAAAAAAAAAAAA1: { title: 'Edited Title', artist: 'Edited Artist' } }),
  });
  const EDITED = { trackId: 'AAAAAAAAAAAAAAAAAAAAA1', title: 'Edited Title', artist: 'Edited Artist', year: 1975 };

  it('current() returns the edited title and artist', async () => {
    const { editions } = await edited.catalog();
    const row = editions.flatMap(({ rows }) => rows).find(({ trackId }) => trackId === EDITED.trackId);
    expect(row).toMatchObject({ title: EDITED.title, artist: EDITED.artist });
  });

  it('the game deck has the edited text and the saved year', async () => {
    const { cards } = await edited.buildGameDeck(() => 0);
    expect(cards.find(({ trackId }) => trackId === EDITED.trackId)).toMatchObject(EDITED);
  });
});
