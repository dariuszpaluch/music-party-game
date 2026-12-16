import { DateTime } from 'luxon';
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
      if (error.code === 'ENOENT') return [];
      throw error;
    },
  );
  const times = await Promise.all(names.map(async (name) => (await stat(join(backupDir, name))).mtime));
  return times.reduce<Date | null>((newest, time) => (!newest || time > newest ? time : newest), null);
};

/** Backs up using the Warsaw date, removes older backups, then purges old tombstones. */
export const runMaintenance = async (
  store: KvStore,
  opts: { backupDir: string; keep?: number; now?: Date },
): Promise<{ backup: string; removed: string[]; purged: number }> => {
  const date = DateTime.fromJSDate(opts.now ?? new Date(), { zone: 'Europe/Warsaw' }).toISODate();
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
  for (const file of removed) await unlink(file);
  const purged = await store.purgeTombstones(30);
  return { backup, removed, purged };
};

/** Runs nightly at 03:00 Warsaw time, logging and reporting failures without rejecting the cron callback. */
export const scheduleMaintenance = (store: KvStore, backupDir: string): ScheduledTask =>
  cron.schedule(
    '0 3 * * *',
    async () => {
      try {
        await runMaintenance(store, { backupDir });
      } catch (error) {
        console.error('[kv] Maintenance failed', error);
        captureError(error, { job: 'kv-maintenance' });
      }
    },
    { timezone: 'Europe/Warsaw' },
  );
