import { closeSync, fsyncSync, openSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { KvConflictError, KvKeyError, KvValueError, KvValueTooLargeError } from './errors';

/** 4 MiB: room for the largest document an app keeps. */
export const KV_MAX_VALUE_BYTES = 4 * 1_048_576;
export const KV_HISTORY_LIMIT = 20;
export const KV_KEY_PATTERN = /^[A-Za-z0-9._:-]{1,200}$/;

export type KvEntry<T> = { value: T; version: number; updatedAt: string };
export type KvKeyInfo = { key: string; version: number; updatedAt: string; size: number };
export type KvItem<T> =
  | { key: string; version: number; seq: number; updatedAt: string; value: T }
  | { key: string; version: number; seq: number; updatedAt: string; deleted: true };
export type KvHistoryEntry<T> = { version: number; updatedAt: string; value: T | null };

/** The data API an app uses; a future HTTP client (stage A) implements the same shape. */
export type Kv = Pick<KvStore, 'get' | 'put' | 'putMany' | 'delete' | 'list' | 'getMany' | 'history'>;

type KvRow = { key: string; value: string | null; version: number; seq: number; updatedAt: string };

/** SQLite key-value store with optimistic writes, previous versions and a change cursor. */
export class KvStore {
  private readonly database: DatabaseSync;
  private readonly now: () => Date;
  private readonly statements;

  /** Opens a store and initializes its schema when opening a new database. */
  constructor(
    readonly path: string,
    opts?: { now?: () => Date },
  ) {
    this.now = opts?.now ?? (() => new Date());
    this.database = new DatabaseSync(path);
    try {
      this.database.exec('PRAGMA busy_timeout = 5000');
      if (path !== ':memory:') this.database.exec('PRAGMA journal_mode = WAL');
      this.transaction('write', () => {
        const schema = this.database.prepare('PRAGMA user_version').get();
        if (schema?.user_version === 0) {
          this.database.exec(`
            CREATE TABLE kv (
              key TEXT PRIMARY KEY,
              value TEXT,
              version INTEGER NOT NULL,
              seq INTEGER NOT NULL,
              updated_at TEXT NOT NULL
            );
            CREATE INDEX kv_seq ON kv (seq);
            CREATE TABLE kv_history (
              key TEXT NOT NULL,
              version INTEGER NOT NULL,
              value TEXT,
              updated_at TEXT NOT NULL,
              PRIMARY KEY (key, version)
            );
            CREATE TABLE kv_meta (
              name TEXT PRIMARY KEY,
              value INTEGER NOT NULL
            );
            INSERT INTO kv_meta (name, value) VALUES ('seq', 0), ('purged_seq', 0);
            PRAGMA user_version = 1;
          `);
        } else if (schema?.user_version !== 1) {
          throw new Error(`Unsupported KV schema version: ${schema?.user_version}`);
        }
      });

      this.statements = {
        get: this.database.prepare('SELECT key, value, version, seq, updated_at AS updatedAt FROM kv WHERE key = ?'),
        list: this.database.prepare(`
          SELECT key, version, updated_at AS updatedAt, length(CAST(value AS BLOB)) AS size
          FROM kv WHERE value IS NOT NULL AND substr(key, 1, length(?)) = ? ORDER BY key
        `),
        snapshot: this.database.prepare(`
          SELECT key, value, version, seq, updated_at AS updatedAt
          FROM kv WHERE value IS NOT NULL AND substr(key, 1, length(?)) = ? ORDER BY key
        `),
        changes: this.database.prepare(`
          SELECT key, value, version, seq, updated_at AS updatedAt
          FROM kv WHERE seq > ? AND substr(key, 1, length(?)) = ? ORDER BY seq
        `),
        meta: this.database.prepare(`
          SELECT (SELECT value FROM kv_meta WHERE name = 'seq') AS seq,
                 (SELECT value FROM kv_meta WHERE name = 'purged_seq') AS purgedSeq
        `),
        nextSeq: this.database.prepare("UPDATE kv_meta SET value = value + 1 WHERE name = 'seq' RETURNING value"),
        archive: this.database.prepare(`
          INSERT OR REPLACE INTO kv_history (key, version, value, updated_at)
          SELECT key, version, value, updated_at FROM kv WHERE key = ?
        `),
        trim: this.database.prepare(`
          DELETE FROM kv_history WHERE key = ? AND version NOT IN (
            SELECT version FROM kv_history WHERE key = ? ORDER BY version DESC LIMIT ?
          )
        `),
        write: this.database.prepare(`
          INSERT INTO kv (key, value, version, seq, updated_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, version = excluded.version,
                                        seq = excluded.seq, updated_at = excluded.updated_at
        `),
        history: this.database.prepare(`
          SELECT version, value, updated_at AS updatedAt FROM kv_history WHERE key = ? ORDER BY version DESC
        `),
        maxHistoryVersion: this.database.prepare(`
          SELECT COALESCE(MAX(version), 0) AS version FROM kv_history WHERE key = ?
        `),
        markPurged: this.database.prepare(`
          UPDATE kv_meta SET value = MAX(value, COALESCE((
            SELECT MAX(seq) FROM kv WHERE value IS NULL AND updated_at < ?
          ), 0)) WHERE name = 'purged_seq'
        `),
        purge: this.database.prepare('DELETE FROM kv WHERE value IS NULL AND updated_at < ?'),
        backup: this.database.prepare('VACUUM INTO ?'),
      };
    } catch (error) {
      this.database.close();
      throw error;
    }
  }

  /** Reads a live value; missing keys and tombstones return null. */
  async get<T>(key: string): Promise<KvEntry<T> | null> {
    this.validateKey(key);
    const row = this.statements.get.get(key) as KvRow | undefined;
    return !row || row.value === null
      ? null
      : { value: JSON.parse(row.value) as T, version: row.version, updatedAt: row.updatedAt };
  }

  /** Writes a JSON value, optionally checking its current live version. */
  async put(key: string, value: unknown, opts?: { ifVersion?: number }): Promise<{ version: number }> {
    return { version: this.write(key, this.serialize(key, value), opts?.ifVersion) };
  }

  /** Writes several JSON values in one transaction: all of them or none. */
  async putMany(entries: { key: string; value: unknown }[]): Promise<void> {
    const rows = entries.map(({ key, value }) => ({ key, json: this.serialize(key, value) }));
    this.transaction('write', () => rows.forEach(({ key, json }) => this.write(key, json)));
  }

  /** Deletes a live key, retaining a tombstone for change readers. */
  async delete(key: string, opts?: { ifVersion?: number }): Promise<void> {
    this.validateKey(key);
    this.write(key, null, opts?.ifVersion);
  }

  /** Lists live keys in key order, with the UTF-8 byte size of their JSON. */
  async list(opts?: { prefix?: string }): Promise<KvKeyInfo[]> {
    const prefix = opts?.prefix ?? '';
    return this.statements.list.all(prefix, prefix) as KvKeyInfo[];
  }

  /** Reads a consistent live snapshot or changes since a global sequence number. */
  async getMany<T>(opts?: {
    prefix?: string;
    since?: number;
  }): Promise<{ items: KvItem<T>[]; seq: number; reset?: true }> {
    const since = opts?.since;
    if (since !== undefined && (!Number.isInteger(since) || since < 0)) {
      throw new RangeError('since must be a non-negative integer');
    }
    return this.transaction('read', () => {
      const { seq, purgedSeq } = this.statements.meta.get() as { seq: number; purgedSeq: number };
      if (since !== undefined && (since > seq || (since > 0 && since < purgedSeq))) {
        return { items: [], seq, reset: true };
      }
      const prefix = opts?.prefix ?? '';
      const rows = (
        since === undefined
          ? this.statements.snapshot.all(prefix, prefix)
          : this.statements.changes.all(since, prefix, prefix)
      ) as KvRow[];
      const items: KvItem<T>[] = rows.map(({ key, value, version, seq, updatedAt }) => {
        const metadata = { key, version, seq, updatedAt };
        return value === null ? { ...metadata, deleted: true } : { ...metadata, value: JSON.parse(value) as T };
      });
      return { items, seq };
    });
  }

  /** Returns up to twenty previous versions, newest first, including tombstones. */
  async history<T>(key: string): Promise<KvHistoryEntry<T>[]> {
    this.validateKey(key);
    const rows = this.statements.history.all(key) as Pick<KvRow, 'value' | 'version' | 'updatedAt'>[];
    return rows.map(({ value, version, updatedAt }) => ({
      value: value === null ? null : (JSON.parse(value) as T),
      version,
      updatedAt,
    }));
  }

  /**
   * Writes a compact SQLite backup, replacing an existing destination file. It writes a temp file in the same
   * folder and renames it, so a reader never sees a half-written backup.
   */
  async backupTo(file: string): Promise<void> {
    const temp = join(dirname(file), `.${basename(file)}.${process.pid}.tmp`);
    rmSync(temp, { force: true });
    try {
      this.statements.backup.run(temp);
      // Flush the file to disk before the rename, so a power cut cannot leave a renamed but empty backup
      const fd = openSync(temp, 'r+');
      try {
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(temp, file);
    } catch (error) {
      rmSync(temp, { force: true });
      throw error;
    }
  }

  /** Removes old tombstones, retaining history and marking expired change cursors. */
  async purgeTombstones(olderThanDays: number): Promise<number> {
    const cutoff = new Date(this.now().getTime() - olderThanDays * 24 * 60 * 60 * 1000).toISOString();
    return this.transaction('write', () => {
      this.statements.markPurged.run(cutoff);
      return Number(this.statements.purge.run(cutoff).changes);
    });
  }

  close(): void {
    this.database.close();
  }

  private validateKey(key: string): void {
    if (!KV_KEY_PATTERN.test(key)) throw new KvKeyError(key);
  }

  /** Checks the key and turns the value into JSON within the size limit. */
  private serialize(key: string, value: unknown): string {
    this.validateKey(key);
    let json: string | undefined;
    try {
      json = JSON.stringify(value);
    } catch (error) {
      throw new KvValueError(key, error instanceof Error ? error.message : String(error));
    }
    if (json === undefined) throw new KvValueError(key, 'JSON.stringify returned undefined');
    const bytes = Buffer.byteLength(json, 'utf8');
    if (bytes > KV_MAX_VALUE_BYTES) throw new KvValueTooLargeError(key, bytes);
    return json;
  }

  private write(key: string, value: string | null, ifVersion?: number): number {
    return this.transaction('write', () => {
      const old = this.statements.get.get(key) as KvRow | undefined;
      const actual = old && old.value !== null ? old.version : 0;
      if (ifVersion !== undefined && ifVersion !== actual) throw new KvConflictError(key, ifVersion, actual);
      if (value === null && actual === 0) return old?.version ?? 0;
      const previousVersion =
        old?.version ?? (this.statements.maxHistoryVersion.get(key) as { version: number }).version;
      const version = previousVersion + 1;
      const { value: seq } = this.statements.nextSeq.get() as { value: number };
      this.statements.archive.run(key);
      this.statements.trim.run(key, key, KV_HISTORY_LIMIT);
      this.statements.write.run(key, value, version, seq, this.now().toISOString());
      return version;
    });
  }

  private transaction<T>(mode: 'read' | 'write', operation: () => T): T {
    // A write inside putMany(): the outer transaction commits or rolls back.
    if (this.database.isTransaction) return operation();
    this.database.exec(mode === 'write' ? 'BEGIN IMMEDIATE' : 'BEGIN');
    try {
      const result = operation();
      this.database.exec('COMMIT');
      return result;
    } catch (error) {
      if (this.database.isTransaction) this.database.exec('ROLLBACK');
      throw error;
    }
  }
}
