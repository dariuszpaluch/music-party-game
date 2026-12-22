import { once } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';

import { KvKeyError, KvValueError, KvValueTooLargeError } from './errors';
import { KV_KEY_PATTERN, KV_MAX_VALUE_BYTES, KvStore } from './KvStore';

describe('KvStore', () => {
  const start = '2026-10-17T10:00:00.000Z';
  let time: number;
  let now: () => Date;
  let store: KvStore;
  let stores: KvStore[];
  let directories: string[];

  beforeEach(() => {
    time = Date.parse(start);
    now = () => new Date(time++);
    store = new KvStore(':memory:', { now });
    stores = [store];
    directories = [];
  });

  afterEach(() => {
    for (const opened of stores) {
      opened.close();
    }

    for (const directory of directories) {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  function tempFile(name: string): string {
    const directory = mkdtempSync(join(tmpdir(), 'kv-store-'));
    directories.push(directory);

    return join(directory, name);
  }

  test('put then get returns the value, version 1 and updatedAt', async () => {
    expect(await store.put('a', { a: 1 })).toEqual({ version: 1 });
    expect(await store.get('a')).toEqual({
      value: { a: 1 },
      version: 1,
      updatedAt: start,
    });
  });

  test('delete removes the value, and a missing key is no error', async () => {
    await store.put('a', 1);
    await store.delete('a');
    await store.delete('a');
    expect(await store.get('a')).toBeNull();
  });

  test('get of a missing key is null', async () => {
    expect(await store.get('missing')).toBeNull();
  });

  test('put again increments the version', async () => {
    await store.put('a', 1);
    expect(await store.put('a', 2)).toEqual({ version: 2 });
    expect(await store.get('a')).toEqual({ value: 2, version: 2, updatedAt: '2026-10-17T10:00:00.001Z' });
  });

  test('rejects keys that do not match the pattern with KvKeyError', async () => {
    expect(KV_KEY_PATTERN.source).toBe('^[A-Za-z0-9._:-]{1,200}$');

    for (const key of ['', 'a/b', 'x'.repeat(201), 'a\n']) {
      await expect(store.get(key)).rejects.toBeInstanceOf(KvKeyError);
      await expect(store.put(key, 1)).rejects.toMatchObject({ key });
    }

    await expect(store.put('x'.repeat(200), 1)).resolves.toEqual({ version: 1 });
    await expect(store.put('A_z.0:-', 1)).resolves.toEqual({ version: 1 });
  });

  test('rejects a value over 4 MiB with KvValueTooLargeError', async () => {
    expect(KV_MAX_VALUE_BYTES).toBe(4_194_304);
    await store.put('a', 1);
    const value = 'x'.repeat(KV_MAX_VALUE_BYTES);
    await expect(store.put('a', value)).rejects.toBeInstanceOf(KvValueTooLargeError);
    await expect(store.put('a', value)).rejects.toMatchObject({ key: 'a', bytes: KV_MAX_VALUE_BYTES + 2 });
    expect(await store.get('a')).toMatchObject({ value: 1, version: 1 });
  });

  test('accepts exactly 4 MiB of JSON and measures multibyte values as UTF-8', async () => {
    const value = 'x'.repeat(KV_MAX_VALUE_BYTES - 2);
    await store.put('limit', value);
    expect(await store.get('limit')).toMatchObject({ value });
    await expect(store.put('unicode', 'ż'.repeat(KV_MAX_VALUE_BYTES / 2))).rejects.toBeInstanceOf(KvValueTooLargeError);
  });

  test.each([undefined, () => 1, 10n])(
    'rejects a non-JSON value %p with KvValueError and keeps the old value',
    async (value) => {
      await store.put('a', { a: 1 });
      await expect(store.put('a', value)).rejects.toBeInstanceOf(KvValueError);
      expect(await store.get('a')).toEqual({ value: { a: 1 }, version: 1, updatedAt: start });
    },
  );

  test('rejects a circular object with KvValueError', async () => {
    const value: { self?: unknown } = {};
    value.self = value;
    await store.put('a', 1);
    await expect(store.put('a', value)).rejects.toBeInstanceOf(KvValueError);
    expect(await store.get('a')).toEqual({ value: 1, version: 1, updatedAt: start });
  });

  test('backupTo writes a readable copy, also over an existing file', async () => {
    const file = tempFile('copy.sqlite');
    await store.put('a', { a: 1 });
    await store.put('a', { a: 2 });
    await store.backupTo(file);
    let copy = new KvStore(file);

    try {
      expect(await copy.get('a')).toEqual(await store.get('a'));
    } finally {
      copy.close();
    }

    writeFileSync(file, 'an existing file');
    await store.put('a', { a: 3 });
    await store.backupTo(file);
    copy = new KvStore(file);
    stores.push(copy);
    expect(await copy.get('a')).toEqual(await store.get('a'));
  });

  test('backupTo leaves no temp file, and keeps the old backup when it fails', async () => {
    const file = tempFile('atomic.sqlite');
    await store.put('a', 1);
    await store.backupTo(file);
    expect(readdirSync(dirname(file))).toEqual(['atomic.sqlite']);
    const missing = join(dirname(file), 'no-such-dir', 'x.sqlite');
    await expect(store.backupTo(missing)).rejects.toThrow();
    expect(readdirSync(dirname(file))).toEqual(['atomic.sqlite']);
    const copy = new KvStore(file);
    stores.push(copy);
    expect(await copy.get('a')).toMatchObject({ value: 1 });
  });

  test('opening a store waits for a concurrent lock before enabling WAL', async () => {
    const file = tempFile('locked.sqlite');
    const database = new DatabaseSync(file);
    database.close();
    const worker = new Worker(
      `const { parentPort, workerData } = require('node:worker_threads');
       const { DatabaseSync } = require('node:sqlite');
       const database = new DatabaseSync(workerData);
       database.exec('BEGIN EXCLUSIVE');
       parentPort.postMessage('locked');
       setTimeout(() => { database.exec('COMMIT'); database.close(); }, 200);`,
      { eval: true, workerData: file },
    );

    try {
      await once(worker, 'message');
      const opened = new KvStore(file);
      stores.push(opened);
      await expect(opened.put('a', 1)).resolves.toEqual({ version: 1 });
    } finally {
      await worker.terminate();
    }
  });

  test('an automatic SQLite rollback preserves the original error and leaves the store usable', async () => {
    const file = tempFile('rollback.sqlite');
    const opened = new KvStore(file);
    stores.push(opened);
    const database = new DatabaseSync(file);

    try {
      database.exec(`
        CREATE TRIGGER abort_write BEFORE INSERT ON kv WHEN NEW.key = 'blocked'
        BEGIN SELECT RAISE(ROLLBACK, 'write aborted'); END;
      `);
    } finally {
      database.close();
    }

    await expect(opened.put('blocked', 1)).rejects.toThrow('write aborted');
    expect(await opened.get('blocked')).toBeNull();
    await expect(opened.put('a', 1)).resolves.toEqual({ version: 1 });
  });

  test('data survives close and reopen of a file store', async () => {
    const file = tempFile('store.sqlite');
    const original = new KvStore(file, { now });
    await original.put('a', 1);
    await original.put('a', 2);
    original.close();
    const reopened = new KvStore(file, { now });
    stores.push(reopened);
    expect(await reopened.get('a')).toEqual({ value: 2, version: 2, updatedAt: '2026-10-17T10:00:00.001Z' });
    const database = new DatabaseSync(file);

    try {
      expect(database.prepare('PRAGMA user_version').get()).toEqual({ user_version: 2 });
      expect(database.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' });
    } finally {
      database.close();
    }
  });

  test('opens a file of schema 1: it drops the history and the tombstones and keeps the values', async () => {
    const file = tempFile('old.sqlite');
    const old = new DatabaseSync(file);
    old.exec(`
      CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT, version INTEGER NOT NULL, seq INTEGER NOT NULL, updated_at TEXT NOT NULL);
      CREATE INDEX kv_seq ON kv (seq);
      CREATE TABLE kv_history (key TEXT NOT NULL, version INTEGER NOT NULL, value TEXT, updated_at TEXT NOT NULL, PRIMARY KEY (key, version));
      CREATE TABLE kv_meta (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
      INSERT INTO kv VALUES ('live', '{"now":true}', 2, 2, '${start}'), ('gone', NULL, 3, 3, '${start}');
      INSERT INTO kv_history VALUES ('live', 1, '{"title":"Old Spotify Title"}', '${start}');
      INSERT INTO kv_meta VALUES ('seq', 3), ('purged_seq', 0);
      PRAGMA user_version = 1;
    `);
    old.close();
    const upgraded = new KvStore(file, { now });
    expect(await upgraded.get('live')).toEqual({ value: { now: true }, version: 2, updatedAt: start });
    expect(await upgraded.get('gone')).toBeNull();
    await expect(upgraded.put('live', { now: false })).resolves.toEqual({ version: 3 });
    upgraded.close();
    expect(readFileSync(file).includes('Old Spotify Title')).toBe(false);
    const database = new DatabaseSync(file);

    try {
      const tables = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
      expect(tables).toEqual([{ name: 'kv' }]);
    } finally {
      database.close();
    }
  });

  test('a replaced value is not left in the file', async () => {
    const file = tempFile('secure.sqlite');
    const opened = new KvStore(file);
    await opened.put('a', { title: 'Replaced Secret Title' });
    await opened.put('a', { title: 'x' });
    opened.close();
    expect(readFileSync(file).includes('Replaced Secret Title')).toBe(false);
  });
});
