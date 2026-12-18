import type { ScheduledTask } from 'node-cron';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { KvStore } from './KvStore';
import { scheduleMaintenance } from './maintenance';

export const STORE_FILE = 'store.sqlite';
const MOUNTINFO = '/proc/self/mountinfo';

let singleton: { store: KvStore; backupDir?: string; maintenance?: ScheduledTask } | undefined;

/** Defaults to `.data` in the working directory. */
export const resolveDataDir = (env: NodeJS.ProcessEnv = process.env): string => resolve(env.DATA_DIR || '.data');

/** `directory` is an absolute path without symlinks. `mountinfo` is the text of `/proc/self/mountinfo`. */
export const isMountPoint = (directory: string, mountinfo: string): boolean =>
  mountinfo
    .split('\n')
    .some(
      (line) =>
        line.split(' ')[4]?.replace(/\\([0-7]{3})/g, (_, code: string) => String.fromCharCode(parseInt(code, 8))) ===
        directory,
    );

/**
 * Opens the store on the first call and starts nightly backups when BACKUP_DIR is set. In production it throws when
 * DATA_DIR is not a mounted volume. ALLOW_DATA_IN_CONTAINER=1 skips this check.
 */
export const getAppStore = (env: NodeJS.ProcessEnv = process.env): KvStore => {
  if (singleton) {
    return singleton.store;
  }

  const directory = resolveDataDir(env);
  let store: KvStore | undefined;

  try {
    mkdirSync(directory, { recursive: true });

    if (
      env.NODE_ENV === 'production' &&
      env.ALLOW_DATA_IN_CONTAINER !== '1' &&
      !isMountPoint(realpathSync(directory), readFileSync(MOUNTINFO, 'utf8'))
    ) {
      throw new Error(
        'it is not a mounted volume, so the next redeploy would delete the data. ' +
          'Mount a volume there, or set ALLOW_DATA_IN_CONTAINER=1 to keep the data in the container on purpose',
      );
    }

    accessSync(directory, constants.W_OK);
    const file = join(directory, STORE_FILE);

    if (existsSync(file)) {
      accessSync(file, constants.W_OK);
    }

    store = new KvStore(file);
    const backupDir = env.BACKUP_DIR || undefined;
    const maintenance = backupDir ? scheduleMaintenance(store, backupDir) : undefined;
    singleton = { store, backupDir, maintenance };

    return store;
  } catch (error) {
    store?.close();

    throw new Error(
      `Cannot open the store in DATA_DIR=${directory}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
};

export const describeAppStore = (): string => {
  const store = getAppStore();

  return `SQLite ${store.path}, ${singleton?.backupDir ? `backups to ${singleton.backupDir}` : 'no backups (BACKUP_DIR not set)'}`;
};

/** Stops maintenance, closes the store and forgets the singleton. */
export const closeAppStore = (): void => {
  if (!singleton) {
    return;
  }

  singleton.maintenance?.stop();
  singleton.store.close();
  singleton = undefined;
};
