import type { RequestHandler } from 'express';

import { newestBackupAt } from './kv/maintenance';

export const BACKUP_STALE_HOURS = 26;
const HOUR_MS = 60 * 60 * 1000;

export type HealthOptions = {
  name: string;
  /** Without it the backup is not checked. */
  backupDir?: string;
  now?: () => Date;
};

/** `GET /healthz`. Always answers 200: a backup problem shows only as `status: "backup-stale"` in the body. */
export const createHealthHandler =
  ({ name, backupDir, now = () => new Date() }: HealthOptions): RequestHandler =>
  async (_req, res) => {
    const newest = backupDir ? await newestBackupAt(backupDir).catch(() => null) : null;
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
