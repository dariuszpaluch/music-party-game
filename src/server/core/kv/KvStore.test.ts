import { once } from 'node:events';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';

import { KvConflictError, KvKeyError, KvValueError, KvValueTooLargeError } from './errors';
import { KV_HISTORY_LIMIT, KV_KEY_PATTERN, KV_MAX_VALUE_BYTES, KvStore } from './KvStore';

describe('KvStore', () => {
  const start = '2026-10-17T10:00:00.000Z';
  const day = 24 * 60 * 60 * 1000;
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
    for (const opened of stores) opened.close();
    for (const directory of directories) rmSync(directory, { recursive: true, force: true });
  });

  function tempFile(name: string): string {
    const directory = mkdtempSync(join(tmpdir(), 'kv-store-'));
    directories.push(directory);
    return join(directory, name);
  }

  test('put then get returns the value, version 1 and updatedAt', async () => {
    expect(await store.put('a', { a: 1 })).toEqual({ version: 1 });
    expect(await store.get('a')).toEqual({ value: { a: 1 }, version: 1, updatedAt: start });
  });

  test('get of a missing key is null', async () => {
    expect(await store.get('missing')).toBeNull();
  });

  test('put again increments the version', async () => {
    await store.put('a', 1);
    expect(await store.put('a', 2)).toEqual({ version: 2 });
    expect(await store.get('a')).toEqual({ value: 2, version: 2, updatedAt: '2026-10-17T10:00:00.001Z' });
  });

  test('ifVersion mismatch throws KvConflictError and keeps the value', async () => {
    await store.put('a', 1);
    await store.put('a', 2);
    await expect(store.put('a', 3, { ifVersion: 5 })).rejects.toBeInstanceOf(KvConflictError);
    await expect(store.put('a', 3, { ifVersion: 5 })).rejects.toMatchObject({ key: 'a', expected: 5, actual: 2 });
    expect(await store.get('a')).toMatchObject({ value: 2, version: 2 });
    expect(await store.getMany({ since: 2 })).toEqual({ items: [], seq: 2 });
    expect(await store.history('a')).toEqual([{ version: 1, value: 1, updatedAt: start }]);
    expect(await store.put('a', 3, { ifVersion: 2 })).toEqual({ version: 3 });
  });

  test('ifVersion 0 creates only', async () => {
    await store.put('a', 1, { ifVersion: 0 });
    await expect(store.put('a', 2, { ifVersion: 0 })).rejects.toMatchObject({ expected: 0, actual: 1 });
  });

  test('a failure during a write rolls back the value, sequence and history trimming', async () => {
    for (let value = 1; value <= 25; value++) await store.put('a', value);
    const entry = await store.get('a');
    const history = await store.history('a');
    const validTime = time;
    time = NaN;
    await expect(store.put('a', 26)).rejects.toThrow();
    expect(await store.get('a')).toEqual(entry);
    expect(await store.history('a')).toEqual(history);
    expect(await store.getMany({ since: 25 })).toEqual({ items: [], seq: 25 });
    time = validTime;
    expect(await store.put('a', 26)).toEqual({ version: 26 });
  });

  test('delete leaves a tombstone: get is null, put after it continues the version', async () => {
    await store.put('a', 1);
    await store.delete('a');
    expect(await store.get('a')).toBeNull();
    expect(await store.list()).toEqual([]);
    expect(await store.put('a', 3)).toEqual({ version: 3 });
  });

  test('delete of a missing key is a no-op and does not move seq', async () => {
    await store.delete('missing');
    await store.delete('missing', { ifVersion: 0 });
    expect(await store.getMany({ since: 0 })).toEqual({ items: [], seq: 0 });
    await store.put('a', 1);
    await store.delete('a');
    await store.delete('a');
    await store.delete('a', { ifVersion: 0 });
    expect(await store.getMany({ since: 2 })).toEqual({ items: [], seq: 2 });
    expect(await store.history('a')).toHaveLength(1);
  });

  test('ifVersion compares against the live version for missing keys and tombstones', async () => {
    await expect(store.put('missing', 1, { ifVersion: 1 })).rejects.toMatchObject({ actual: 0 });
    await expect(store.delete('missing', { ifVersion: 1 })).rejects.toBeInstanceOf(KvConflictError);
    await store.put('a', 1);
    await expect(store.delete('a', { ifVersion: 0 })).rejects.toMatchObject({ expected: 0, actual: 1 });
    expect(await store.get('a')).toMatchObject({ value: 1, version: 1 });
    await store.delete('a', { ifVersion: 1 });
    await expect(store.delete('a', { ifVersion: 2 })).rejects.toMatchObject({ expected: 2, actual: 0 });
    await expect(store.put('a', 3, { ifVersion: 2 })).rejects.toMatchObject({ expected: 2, actual: 0 });
    expect(await store.put('a', 3, { ifVersion: 0 })).toEqual({ version: 3 });
  });

  test('history keeps the previous 20 versions, newest first', async () => {
    expect(KV_HISTORY_LIMIT).toBe(20);
    for (let version = 1; version <= 25; version++) await store.put('a', version);
    const history = await store.history<number>('a');
    expect(history).toHaveLength(20);
    expect(history.map((entry) => entry.version)).toEqual(Array.from({ length: 20 }, (_, i) => 24 - i));
    expect(history[0]).toEqual({ version: 24, value: 24, updatedAt: '2026-10-17T10:00:00.023Z' });
    expect(await store.history('missing')).toEqual([]);
  });

  test('history records a delete as value null', async () => {
    await store.put('a', { a: 1 });
    await store.delete('a');
    await store.put('a', 3);
    expect(await store.history('a')).toEqual([
      { version: 2, value: null, updatedAt: '2026-10-17T10:00:00.001Z' },
      { version: 1, value: { a: 1 }, updatedAt: start },
    ]);
  });

  test('put after a purged tombstone continues versions and keeps new history first', async () => {
    for (let version = 1; version <= 30; version++) await store.put('a', version);
    await store.delete('a');
    const oldHistory = await store.history<number>('a');
    time += 31 * day;
    expect(await store.purgeTombstones(30)).toBe(1);
    expect(await store.history('a')).toEqual(oldHistory);
    await expect(store.put('a', 'conflict', { ifVersion: 30 })).rejects.toMatchObject({ actual: 0 });

    const recreated = await store.put('a', 'recreated', { ifVersion: 0 });
    const updated = await store.put('a', 'updated');

    expect(recreated).toEqual({ version: 31 });
    expect(updated).toEqual({ version: 32 });
    expect(await store.get('a')).toMatchObject({ value: 'updated', version: 32 });
    const history = await store.history<number | string>('a');
    expect(history).toHaveLength(KV_HISTORY_LIMIT);
    expect(history[0]).toMatchObject({ version: 31, value: 'recreated' });
    expect(history.slice(1)).toEqual(oldHistory.slice(0, KV_HISTORY_LIMIT - 1));
  });

  test('list returns live keys by key, filtered by prefix, with JSON byte size', async () => {
    await store.put('b', 2);
    await store.put('a:2', 'żółć');
    await store.put('a:1', { a: 1 });
    await store.put('a:deleted', false);
    await store.delete('a:deleted');
    expect(await store.list()).toEqual([
      { key: 'a:1', version: 1, updatedAt: '2026-10-17T10:00:00.002Z', size: 7 },
      {
        key: 'a:2',
        version: 1,
        updatedAt: '2026-10-17T10:00:00.001Z',
        size: Buffer.byteLength(JSON.stringify('żółć')),
      },
      { key: 'b', version: 1, updatedAt: start, size: 1 },
    ]);
    expect((await store.list({ prefix: 'a:' })).map((entry) => entry.key)).toEqual(['a:1', 'a:2']);
    expect(await store.list({ prefix: 'absent' })).toEqual([]);
  });

  test('getMany without since returns live values by key', async () => {
    await store.put('b', false);
    await store.put('a', null);
    await store.put('c', 3);
    await store.delete('c');
    expect(await store.get('a')).toMatchObject({ value: null, version: 1 });
    expect(await store.getMany()).toEqual({
      items: [
        { key: 'a', version: 1, seq: 2, updatedAt: '2026-10-17T10:00:00.001Z', value: null },
        { key: 'b', version: 1, seq: 1, updatedAt: start, value: false },
      ],
      seq: 4,
    });
    expect(await store.getMany({ prefix: 'a' })).toMatchObject({ items: [{ key: 'a', value: null }], seq: 4 });
  });

  test('getMany since returns changed and deleted keys by seq and the new cursor', async () => {
    await store.put('x', 1);
    await store.put('z', 2);
    await store.put('a', 3);
    await store.delete('x');
    await store.put('z', 4);
    expect(await store.getMany({ since: 2 })).toEqual({
      items: [
        { key: 'a', version: 1, seq: 3, updatedAt: '2026-10-17T10:00:00.002Z', value: 3 },
        { key: 'x', version: 2, seq: 4, updatedAt: '2026-10-17T10:00:00.003Z', deleted: true },
        { key: 'z', version: 2, seq: 5, updatedAt: '2026-10-17T10:00:00.004Z', value: 4 },
      ],
      seq: 5,
    });
    expect(await store.getMany({ prefix: 'x', since: 2 })).toMatchObject({
      items: [{ key: 'x', deleted: true }],
      seq: 5,
    });
  });

  test('getMany since the current seq returns no items and the same seq', async () => {
    await store.put('a', 1);
    expect(await store.getMany({ since: 1 })).toEqual({ items: [], seq: 1 });
  });

  test.each([-1, 0.5, NaN, Infinity, -Infinity])('getMany rejects invalid since %p', async (since) => {
    await expect(store.getMany({ since })).rejects.toThrow(new RangeError('since must be a non-negative integer'));
  });

  test('getMany resets a cursor above the current sequence, including an empty restored store', async () => {
    expect(await store.getMany({ since: 1 })).toEqual({ items: [], seq: 0, reset: true });
    await store.put('a', 1);
    expect(await store.getMany({ since: 2 })).toEqual({ items: [], seq: 1, reset: true });
  });

  test('getMany since older than purged tombstones returns reset', async () => {
    await store.put('x', 1);
    await store.delete('x');
    time += 31 * day;
    expect(await store.purgeTombstones(30)).toBe(1);
    expect(await store.getMany({ since: 1 })).toEqual({ items: [], seq: 2, reset: true });
    expect(await store.getMany({ since: 0 })).toEqual({ items: [], seq: 2 });
    expect(await store.getMany({ since: 2 })).toEqual({ items: [], seq: 2 });
    expect(await store.getMany()).toEqual({ items: [], seq: 2 });
    expect(await store.history('x')).toEqual([{ version: 1, value: 1, updatedAt: start }]);
    expect(await store.purgeTombstones(30)).toBe(0);
    expect(await store.getMany({ since: 1 })).toMatchObject({ reset: true });
  });

  test('purgeTombstones removes only tombstones older than the given days', async () => {
    await store.put('old', 1);
    await store.delete('old');
    await store.put('live', 2);
    time += 31 * day;
    await store.put('young', 3);
    await store.delete('young');
    expect(await store.purgeTombstones(30)).toBe(1);
    expect(await store.getMany({ since: 2 })).toMatchObject({
      items: [
        { key: 'live', value: 2 },
        { key: 'young', deleted: true },
      ],
      seq: 5,
    });
    expect(await store.getMany({ since: 0 })).toEqual(await store.getMany({ since: 2 }));
    expect(await store.get('live')).toMatchObject({ value: 2 });
    time += 31 * day;
    expect(await store.purgeTombstones(30)).toBe(1);
    expect(await store.getMany({ since: 4 })).toMatchObject({ reset: true });
  });

  test('prefixes are literal and case sensitive, including underscores', async () => {
    for (const key of ['a', 'A', '_internal', 'internal']) await store.put(key, key);
    expect((await store.list({ prefix: 'a' })).map((entry) => entry.key)).toEqual(['a']);
    expect((await store.getMany({ prefix: '_' })).items.map((entry) => entry.key)).toEqual(['_internal']);
    expect(await store.list({ prefix: '%' })).toEqual([]);
    expect((await store.list({ prefix: '' })).length).toBe(4);
  });

  test('rejects keys that do not match the pattern with KvKeyError', async () => {
    expect(KV_KEY_PATTERN.source).toBe('^[A-Za-z0-9._:-]{1,200}$');
    for (const key of ['', 'a/b', 'x'.repeat(201), 'a\n']) {
      await expect(store.get(key)).rejects.toBeInstanceOf(KvKeyError);
      await expect(store.put(key, 1)).rejects.toMatchObject({ key });
      await expect(store.delete(key)).rejects.toBeInstanceOf(KvKeyError);
      await expect(store.history(key)).rejects.toBeInstanceOf(KvKeyError);
    }
    await expect(store.put('x'.repeat(200), 1)).resolves.toEqual({ version: 1 });
    await expect(store.put('A_z.0:-', 1)).resolves.toEqual({ version: 1 });
  });

  test('putMany writes every value in one transaction', async () => {
    await store.putMany([
      { key: 'a', value: 1 },
      { key: 'b', value: 2 },
    ]);
    expect(await store.getMany()).toMatchObject({
      items: [
        { key: 'a', value: 1 },
        { key: 'b', value: 2 },
      ],
      seq: 2,
    });
  });

  test('putMany writes nothing when one value is invalid', async () => {
    await expect(
      store.putMany([
        { key: 'a', value: 1 },
        { key: 'b', value: 'x'.repeat(KV_MAX_VALUE_BYTES) },
      ]),
    ).rejects.toBeInstanceOf(KvValueTooLargeError);
    expect(await store.get('a')).toBeNull();
  });

  test('putMany rolls back the earlier writes when a later write fails', async () => {
    // Fail the second row write inside SQLite's transaction (the statement is private).
    const { write } = (store as unknown as { statements: { write: { run: (...args: unknown[]) => unknown } } })
      .statements;
    const original = write.run.bind(write);
    let calls = 0;
    write.run = (...args) => {
      calls += 1;
      if (calls === 2) throw new Error('disk full');
      return original(...args);
    };
    await expect(
      store.putMany([
        { key: 'a', value: 1 },
        { key: 'b', value: 2 },
      ]),
    ).rejects.toThrow('disk full');
    expect(await store.getMany()).toEqual({ items: [], seq: 0 });
  });

  test('rejects a value over 4 MiB with KvValueTooLargeError', async () => {
    expect(KV_MAX_VALUE_BYTES).toBe(4_194_304);
    await store.put('a', 1);
    const value = 'x'.repeat(KV_MAX_VALUE_BYTES);
    await expect(store.put('a', value)).rejects.toBeInstanceOf(KvValueTooLargeError);
    await expect(store.put('a', value)).rejects.toMatchObject({ key: 'a', bytes: KV_MAX_VALUE_BYTES + 2 });
    expect(await store.get('a')).toMatchObject({ value: 1, version: 1 });
    expect(await store.getMany({ since: 1 })).toEqual({ items: [], seq: 1 });
  });

  test('accepts exactly 4 MiB of JSON and measures multibyte values as UTF-8', async () => {
    const value = 'x'.repeat(KV_MAX_VALUE_BYTES - 2);
    await store.put('limit', value);
    expect(await store.get('limit')).toMatchObject({ value });
    expect(await store.list()).toMatchObject([{ size: KV_MAX_VALUE_BYTES }]);
    await expect(store.put('unicode', 'ż'.repeat(KV_MAX_VALUE_BYTES / 2))).rejects.toBeInstanceOf(KvValueTooLargeError);
  });

  test.each([undefined, () => 1, 10n])(
    'rejects a non-JSON value %p with KvValueError and keeps the old value',
    async (value) => {
      await store.put('a', { a: 1 });
      await expect(store.put('a', value)).rejects.toBeInstanceOf(KvValueError);
      expect(await store.get('a')).toEqual({ value: { a: 1 }, version: 1, updatedAt: start });
      expect(await store.getMany({ since: 1 })).toEqual({ items: [], seq: 1 });
      expect(await store.history('a')).toEqual([]);
    },
  );

  test('rejects a circular object with KvValueError', async () => {
    const value: { self?: unknown } = {};
    value.self = value;
    await store.put('a', 1);
    await expect(store.put('a', value)).rejects.toBeInstanceOf(KvValueError);
    expect(await store.get('a')).toEqual({ value: 1, version: 1, updatedAt: start });
    expect(await store.getMany({ since: 1 })).toEqual({ items: [], seq: 1 });
    expect(await store.history('a')).toEqual([]);
  });

  test('backupTo writes a readable copy, also over an existing file', async () => {
    const file = tempFile('copy.sqlite');
    await store.put('a', { a: 1 });
    await store.put('a', { a: 2 });
    await store.backupTo(file);
    let copy = new KvStore(file);
    try {
      expect(await copy.get('a')).toEqual(await store.get('a'));
      expect(await copy.history('a')).toEqual(await store.history('a'));
    } finally {
      copy.close();
    }
    writeFileSync(file, 'an existing file');
    await store.put('a', { a: 3 });
    await store.backupTo(file);
    copy = new KvStore(file);
    stores.push(copy);
    expect(await copy.get('a')).toEqual(await store.get('a'));
    expect(await copy.getMany()).toEqual(await store.getMany());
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
    expect(await opened.getMany({ since: 0 })).toEqual({ items: [], seq: 0 });
    await expect(opened.put('a', 1)).resolves.toEqual({ version: 1 });
  });

  test('data survives close and reopen of a file store', async () => {
    const file = tempFile('store.sqlite');
    const original = new KvStore(file, { now });
    await original.put('a', 1);
    await original.put('a', 2);
    await original.put('deleted', true);
    await original.delete('deleted');
    original.close();
    const reopened = new KvStore(file, { now });
    stores.push(reopened);
    expect(await reopened.get('a')).toEqual({ value: 2, version: 2, updatedAt: '2026-10-17T10:00:00.001Z' });
    expect(await reopened.history('a')).toEqual([{ value: 1, version: 1, updatedAt: start }]);
    expect(await reopened.getMany({ since: 3 })).toMatchObject({ items: [{ key: 'deleted', deleted: true }], seq: 4 });
    const database = new DatabaseSync(file);
    try {
      expect(database.prepare('PRAGMA user_version').get()).toEqual({ user_version: 1 });
      expect(database.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' });
    } finally {
      database.close();
    }
  });
});
