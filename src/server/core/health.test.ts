import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'fs';
import type { Server } from 'http';
import os from 'os';
import path from 'path';

import { createAppServer } from './server';

type HealthBody = { status: string; app: string; backup: { newest: string | null; ageHours: number | null } };

describe('/healthz backup age', () => {
  const HOUR_MS = 3_600_000;
  let dir: string;
  let server: Server | undefined;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'core-backups-'));
  });
  afterEach(() => {
    server?.close();
    server = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  /**
   * Starts createAppServer and calls `GET /healthz`.
   * @param backupDir - Backup folder passed to the server.
   * @param backupAgeHours - When set, a snapshot of this age is written first.
   */
  const health = async (backupDir: string | undefined, backupAgeHours?: number) => {
    if (backupAgeHours !== undefined) {
      const file = path.join(dir, 'store-2026-11-09.sqlite');
      writeFileSync(file, 'x');
      const at = new Date(Date.now() - backupAgeHours * HOUR_MS);
      utimesSync(file, at, at);
    }

    const app = createAppServer({ name: 'test', rootDir: os.tmpdir(), manifest: {}, sentryDsn: '', backupDir });
    const port = await new Promise<number>((resolve) => {
      server = app.listen(0, () => {
        const address = server?.address();
        resolve(typeof address === 'object' && address ? address.port : 0);
      });
    });
    const res = await fetch(`http://127.0.0.1:${port}/healthz`);

    return { status: res.status, body: (await res.json()) as HealthBody };
  };

  it('is ok for a fresh backup', async () => {
    const { status, body } = await health(dir, 2);
    expect(status).toBe(200);
    expect(body).toMatchObject({ status: 'ok', app: 'test' });
    expect(body.backup.ageHours).toBeCloseTo(2, 0);
  });

  it('says backup-stale (still 200) for an old backup or none', async () => {
    const old = await health(dir, 30);
    expect([old.status, old.body.status]).toEqual([200, 'backup-stale']);
    server?.close();
    rmSync(path.join(dir, 'store-2026-11-09.sqlite'));
    const none = await health(dir);
    expect([none.status, none.body.status, none.body.backup.newest]).toEqual([200, 'backup-stale', null]);
  });

  it('is ok without a backup folder (backups off, e.g. local dev)', async () => {
    const { body } = await health(undefined);
    expect(body).toMatchObject({ status: 'ok', backup: { newest: null, ageHours: null } });
  });
});
