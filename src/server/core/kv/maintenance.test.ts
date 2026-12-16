import cron from 'node-cron';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as errorTracking from '../errorTracking';
import { KvStore } from './KvStore';
import { BACKUP_KEEP, newestBackupAt, runMaintenance, scheduleMaintenance } from './maintenance';

describe('maintenance', () => {
  let directory: string;
  let store: KvStore;
  let time: Date;
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'kv-maintenance-'));
    time = new Date('2026-09-01T12:00:00Z');
    store = new KvStore(':memory:', { now: () => time });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    store.close();
    rmSync(directory, { recursive: true, force: true });
  });

  test('runMaintenance writes store-<Warsaw date>.sqlite', async () => {
    await store.put('a', { saved: true });
    const backupDir = join(directory, 'nested');
    const result = await runMaintenance(store, { backupDir, now: new Date('2026-10-17T23:30:00Z') });
    expect(result).toEqual({ backup: join(backupDir, 'store-2026-10-18.sqlite'), removed: [], purged: 0 });
    const backup = new KvStore(result.backup);
    try {
      expect(await backup.get('a')).toMatchObject({ value: { saved: true } });
    } finally {
      backup.close();
    }
  });

  test('runMaintenance keeps the 14 newest backups', async () => {
    for (let day = 1; day <= 16; day++) {
      writeFileSync(join(directory, `store-2026-10-${String(day).padStart(2, '0')}.sqlite`), 'old backup');
    }
    writeFileSync(join(directory, 'unrelated.sqlite'), 'keep');
    writeFileSync(join(directory, 'store-manual.sqlite'), 'keep');
    mkdirSync(join(directory, 'store-directory.sqlite'));
    const result = await runMaintenance(store, { backupDir: directory, now: new Date('2026-10-16T10:00Z') });
    expect(BACKUP_KEEP).toBe(14);
    expect(result.removed).toEqual([
      join(directory, 'store-2026-10-01.sqlite'),
      join(directory, 'store-2026-10-02.sqlite'),
    ]);
    expect(readdirSync(directory).filter((file) => file.startsWith('store-2026'))).toHaveLength(14);
    expect(existsSync(join(directory, 'unrelated.sqlite'))).toBe(true);
    expect(existsSync(join(directory, 'store-manual.sqlite'))).toBe(true);
    expect(existsSync(join(directory, 'store-directory.sqlite'))).toBe(true);
  });

  test('runMaintenance supports a custom keep count', async () => {
    await runMaintenance(store, { backupDir: directory, now: new Date('2026-10-16T10:00Z') });
    const result = await runMaintenance(store, { backupDir: directory, keep: 1, now: new Date('2026-10-17T10:00Z') });
    expect(result.removed).toEqual([join(directory, 'store-2026-10-16.sqlite')]);
  });

  test('runMaintenance purges tombstones older than 30 days after the backup', async () => {
    await store.put('old', 1);
    await store.delete('old');
    time = new Date('2026-10-17T12:00Z');
    await store.put('recent', 2);
    await store.delete('recent');
    const result = await runMaintenance(store, { backupDir: directory, now: time });
    expect(result.purged).toBe(1);
    expect(await store.getMany({ since: 1 })).toMatchObject({ reset: true });
    const backup = new KvStore(result.backup);
    try {
      expect(await backup.getMany({ since: 1 })).toMatchObject({
        items: [
          { key: 'old', deleted: true },
          { key: 'recent', deleted: true },
        ],
      });
    } finally {
      backup.close();
    }
  });

  test('scheduleMaintenance uses Warsaw 03:00 and catches and logs failures', async () => {
    const schedule = jest.spyOn(cron, 'schedule').mockImplementation(jest.fn());
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const error = new Error('backup failed');
    jest.spyOn(store, 'backupTo').mockRejectedValueOnce(error);
    scheduleMaintenance(store, directory);
    expect(schedule).toHaveBeenCalledWith('0 3 * * *', expect.any(Function), { timezone: 'Europe/Warsaw' });
    const callback = schedule.mock.calls[0][1] as () => Promise<void>;
    await expect(callback()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith('[kv] Maintenance failed', error);
  });

  test('scheduleMaintenance reports a failed backup to error tracking', async () => {
    const schedule = jest.spyOn(cron, 'schedule').mockImplementation(jest.fn());
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const capture = jest.spyOn(errorTracking, 'captureError').mockImplementation(() => undefined);
    const error = new Error('backup failed');
    jest.spyOn(store, 'backupTo').mockRejectedValueOnce(error);
    scheduleMaintenance(store, directory);
    await (schedule.mock.calls[0][1] as () => Promise<void>)();
    expect(capture).toHaveBeenCalledWith(error, { job: 'kv-maintenance' });
  });

  test('newestBackupAt returns the newest snapshot time, ignoring other files', async () => {
    const old = join(directory, 'store-2026-10-01.sqlite');
    const recent = join(directory, 'store-2026-10-02.sqlite');
    writeFileSync(old, 'x');
    writeFileSync(recent, 'x');
    writeFileSync(join(directory, 'pre-migration-v2.sqlite'), 'x');
    utimesSync(old, new Date('2026-10-01T03:00:00Z'), new Date('2026-10-01T03:00:00Z'));
    utimesSync(recent, new Date('2026-10-02T03:00:00Z'), new Date('2026-10-02T03:00:00Z'));
    utimesSync(join(directory, 'pre-migration-v2.sqlite'), new Date(), new Date());
    expect(await newestBackupAt(directory)).toEqual(new Date('2026-10-02T03:00:00Z'));
  });

  test('newestBackupAt returns null for an empty or missing folder', async () => {
    expect(await newestBackupAt(directory)).toBeNull();
    expect(await newestBackupAt(join(directory, 'missing'))).toBeNull();
  });
});
