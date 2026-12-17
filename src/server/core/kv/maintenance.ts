import cron, { ScheduledTask } from 'node-cron';
import { mkdir, readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';

import { captureError } from '../errorTracking';
import { KvStore } from './KvStore';

export const BACKUP_KEEP = 14;

const BACKUP_FILE = /^store-\d{4}-\d{2}-\d{2}\.sqlite$/;

/**
 * Finds the newest nightly snapshot, for the `/healthz` check.
 * @param backupDir - Folder with the `store-YYYY-MM-DD.sqlite` files.
 * @returns the modification time of the newest snapshot, or null when there is none (or no folder).
 */
export const newestBackupAt = async (backupDir: string): Promise<Date | null> => {
  const names = await readdir(backupDir, { withFileTypes: true }).then(
    (files) => files.filter((file) => file.isFile() && BACKUP_FILE.test(file.name)).map((file) => file.name),
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') {
        return [];
      }

      throw error;
    },
  );
  const times = await Promise.all(names.map(async (name) => (await stat(join(backupDir, name))).mtime));

  return times.reduce<Date | null>((newest, time) => (!newest || time > newest ? time : newest), null);
};

const twoDigits = (n: number): string => String(n).padStart(2, '0');

/** Backs up with the date in the server time zone (`TZ`), then removes older backups. */
export const runMaintenance = async (
  store: KvStore,
  opts: { backupDir: string; keep?: number; now?: Date },
): Promise<{ backup: string; removed: string[] }> => {
  const now = opts.now ?? new Date();
  const date = `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}`;
  const backup = join(opts.backupDir, `store-${date}.sqlite`);
  await mkdir(opts.backupDir, { recursive: true });
  await store.backupTo(backup);
  const files = (await readdir(opts.backupDir, { withFileTypes: true }))
    .filter((file) => file.isFile() && BACKUP_FILE.test(file.name))
    .map((file) => file.name)
    .sort();
  const removed = files
    .slice(0, Math.max(0, files.length - (opts.keep ?? BACKUP_KEEP)))
    .map((file) => join(opts.backupDir, file));

  for (const file of removed) {
    await unlink(file);
  }

  return { backup, removed };
};

/** Runs nightly at 03:00 server time (`TZ`), logging and reporting failures without rejecting the cron callback. */
export const scheduleMaintenance = (store: KvStore, backupDir: string): ScheduledTask =>
  cron.schedule('0 3 * * *', async () => {
    try {
      await runMaintenance(store, { backupDir });
    } catch (error) {
      console.error('[kv] Maintenance failed', error);
      captureError(error, { job: 'kv-maintenance' });
    }
  });
