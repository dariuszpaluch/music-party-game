import type { RequestHandler } from 'express';

import { newestBackupAt } from './kv/maintenance';

/** A backup runs every night; more than 26 hours without a new one means a problem. */
export const BACKUP_STALE_HOURS = 26;
const HOUR_MS = 60 * 60 * 1000;

export type HealthOptions = {
  /** App name, shown in the answer. */
  name: string;
  /** Backup folder. Without it the backup is not checked. */
  backupDir?: string;
  now?: () => Date;
};

/**
 * `GET /healthz`. Always answers 200, so Docker never restarts the app for a backup problem; the uptime monitor
 * looks for `"status":"ok"` in the body.
 * @param options - App name, backup folder and clock.
 */
export const createHealthHandler =
  ({ name, backupDir, now = () => new Date() }: HealthOptions): RequestHandler =>
  async (_req, res) => {
    const newest = backupDir
      ? // Not reported: the Docker healthcheck calls this every 30 s; the nightly backup job reports its own errors
        await newestBackupAt(backupDir).catch(() => null)
      : null;
    const ageHours = newest ? Math.max(0, (now().getTime() - newest.getTime()) / HOUR_MS) : null;
    const stale = Boolean(backupDir) && (ageHours === null || ageHours > BACKUP_STALE_HOURS);
    res.json({
      status: stale ? 'backup-stale' : 'ok',
      app: name,
      uptime: Math.round(process.uptime()),
      backup: {
        newest: newest?.toISOString() ?? null,
        ageHours: ageHours === null ? null : Math.round(ageHours * 10) / 10,
      },
    });
  };
