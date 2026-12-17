import { closeSync, fsyncSync, openSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { KvKeyError, KvValueError, KvValueTooLargeError } from './errors';

export const KV_MAX_VALUE_BYTES = 4 * 1_048_576;
export const KV_KEY_PATTERN = /^[A-Za-z0-9._:-]{1,200}$/;

export type KvEntry<T> = { value: T; version: number; updatedAt: string };

/** The data API an app uses. */
export type Kv = Pick<KvStore, 'get' | 'put'>;

type KvRow = { value: string; version: number; updatedAt: string };

const SCHEMA_VERSION = 2;

/** SQLite key-value store of JSON documents. It keeps no earlier versions of a value. */
export class KvStore {
  private readonly database: DatabaseSync;
  private readonly now: () => Date;
  private readonly statements;

  /** Opens a store. It creates the schema in a new file and upgrades a file of an older schema version. */
  constructor(
    readonly path: string,
    opts?: { now?: () => Date },
  ) {
    this.now = opts?.now ?? (() => new Date());
    this.database = new DatabaseSync(path);

    try {
      this.database.exec('PRAGMA busy_timeout = 5000');

      if (path !== ':memory:') {
        this.database.exec('PRAGMA journal_mode = WAL');
      }

      // A replaced value must not stay in a free page of the file: the Spotify rules forbid keeping that data
      this.database.exec('PRAGMA secure_delete = ON');
      const upgraded = this.transaction('write', () => this.migrate());

      if (upgraded && path !== ':memory:') {
        this.database.exec('VACUUM');
      }

      this.statements = {
        get: this.database.prepare('SELECT value, version, updated_at AS updatedAt FROM kv WHERE key = ?'),
        write: this.database.prepare(`
          INSERT INTO kv (key, value, version, updated_at) VALUES (?, ?, 1, ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value, version = version + 1,
                                        updated_at = excluded.updated_at
          RETURNING version
        `),
        backup: this.database.prepare('VACUUM INTO ?'),
      };
    } catch (error) {
      this.database.close();

      throw error;
    }
  }

  /** Reads a value; a missing key returns null. */
  async get<T>(key: string): Promise<KvEntry<T> | null> {
    this.validateKey(key);
    const row = this.statements.get.get(key) as KvRow | undefined;

    return row ? { value: JSON.parse(row.value) as T, version: row.version, updatedAt: row.updatedAt } : null;
  }

  /** Writes a JSON value and replaces the old one. */
  async put(key: string, value: unknown): Promise<{ version: number }> {
    const json = this.serialize(key, value);

    return this.transaction('write', () => {
      const { version } = this.statements.write.get(key, json, this.now().toISOString()) as { version: number };

      return { version };
    });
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

  close(): void {
    this.database.close();
  }

  private validateKey(key: string): void {
    if (!KV_KEY_PATTERN.test(key)) {
      throw new KvKeyError(key);
    }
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

    if (json === undefined) {
      throw new KvValueError(key, 'JSON.stringify returned undefined');
    }

    const bytes = Buffer.byteLength(json, 'utf8');

    if (bytes > KV_MAX_VALUE_BYTES) {
      throw new KvValueTooLargeError(key, bytes);
    }

    return json;
  }

  /** Creates the schema, or upgrades schema 1 (it had a history of old values, tombstones and a change cursor). */
  private migrate(): boolean {
    const schema = this.database.prepare('PRAGMA user_version').get();

    if (schema?.user_version === SCHEMA_VERSION) {
      return false;
    }

    if (schema?.user_version === 0) {
      this.database.exec(`
        CREATE TABLE kv (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          version INTEGER NOT NULL,
          updated_at TEXT NOT NULL
        );
        PRAGMA user_version = ${SCHEMA_VERSION};
      `);

      return false;
    }

    if (schema?.user_version !== 1) {
      throw new Error(`Unsupported KV schema version: ${schema?.user_version}`);
    }

    this.database.exec(`
      DROP TABLE IF EXISTS kv_history;
      DROP TABLE IF EXISTS kv_meta;
      DROP INDEX IF EXISTS kv_seq;
      DELETE FROM kv WHERE value IS NULL;
      ALTER TABLE kv DROP COLUMN seq;
      PRAGMA user_version = ${SCHEMA_VERSION};
    `);

    return true;
  }

  private transaction<T>(mode: 'read' | 'write', operation: () => T): T {
    if (this.database.isTransaction) {
      return operation();
    }

    this.database.exec(mode === 'write' ? 'BEGIN IMMEDIATE' : 'BEGIN');

    try {
      const result = operation();
      this.database.exec('COMMIT');

      return result;
    } catch (error) {
      if (this.database.isTransaction) {
        this.database.exec('ROLLBACK');
      }

      throw error;
    }
  }
}
