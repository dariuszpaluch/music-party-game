import { KvStore } from '@home/core';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

import type { DecksStatus } from '../../shared/decks';
import { createApp } from '../app';

const HOST_KEY = 'test-host-key';
const HOST = { Cookie: `music-party-host=${HOST_KEY}` };
const FIXTURES = path.join(__dirname, 'fixtures');

describe('deck routes (host settings, fixture editions)', () => {
  let server: Server;
  let url: string;

  const start = async (decksDir: string): Promise<void> => {
    const app = createApp({
      store: new KvStore(':memory:'),
      rootDir: path.join(__dirname, '../..'),
      hostKey: HOST_KEY,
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
      headers: { ...HOST, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  it('lists the 12 editions with counts; only the ones with a file can be picked', async () => {
    await start(FIXTURES);
    const status = (await (await host('GET')).json()) as DecksStatus;
    expect(status.folderFound).toBe(true);
    expect(status.editions).toHaveLength(12);
    expect(status.editions.slice(0, 3)).toEqual([
      { code: 'aaae0001', available: true, broken: false, cards: 3, skipped: 2 },
      { code: 'aaae0002', available: true, broken: false, cards: 2, skipped: 2 },
      { code: 'aaae0004', available: true, broken: false, cards: 10, skipped: 0 },
    ]);
    expect(status).toMatchObject({ picked: ['aaae0001'], deckSize: 3, skipped: 2 });
    expect((await host('POST', { picked: ['aaae0008'] })).status).toBe(400);
  });

  it('saves the pick, counts each track once and refuses an empty pick', async () => {
    await start(FIXTURES);
    const saved = await host('POST', { picked: ['aaae0001', 'aaae0002', 'aaae0004'] });
    expect(await saved.json()).toMatchObject({
      picked: ['aaae0001', 'aaae0002', 'aaae0004'],
      deckSize: 13,
      skipped: 4,
    });
    expect(await (await host('GET')).json()).toMatchObject({ deckSize: 13 });
    expect((await host('POST', { picked: [] })).status).toBe(400);
    expect(await (await host('GET')).json()).toMatchObject({ picked: ['aaae0001', 'aaae0002', 'aaae0004'] });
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
      writeFileSync(path.join(dir, 'aaae0001-bad.csv'), 'card,artist,title,year,year_source,spotify\n1,"A,B\n');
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

  it('is host only', async () => {
    await start(FIXTURES);
    expect((await fetch(`${url}/api/host/decks`)).status).toBe(403);
  });
});
