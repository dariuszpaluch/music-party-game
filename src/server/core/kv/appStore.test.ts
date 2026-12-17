import fs, { chmodSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { closeAppStore, describeAppStore, getAppStore, isMountPoint, resolveDataDir, STORE_FILE } from './appStore';
import * as maintenance from './maintenance';

describe('appStore', () => {
  let directory: string;
  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'kv-app-'));
  });
  afterEach(() => {
    closeAppStore();
    jest.restoreAllMocks();
    rmSync(directory, { recursive: true, force: true });
  });

  test('getAppStore opens store.sqlite in DATA_DIR and returns the same instance', async () => {
    const env = { DATA_DIR: join(directory, 'nested') };
    const store = getAppStore(env);
    expect(STORE_FILE).toBe('store.sqlite');
    expect(store.path).toBe(join(env.DATA_DIR, STORE_FILE));
    expect(getAppStore({ DATA_DIR: 'ignored' })).toBe(store);
    await store.put('persisted', true);
    closeAppStore();
    expect(await getAppStore(env).get('persisted')).toMatchObject({ value: true });
  });

  test('resolveDataDir defaults to .data in the working directory', () => {
    expect(resolveDataDir({})).toBe(resolve('.data'));
    expect(resolveDataDir({ DATA_DIR: 'relative' })).toBe(resolve('relative'));
  });

  test('getAppStore throws a message naming DATA_DIR when the folder cannot be created', () => {
    const file = join(directory, 'a-file.txt');
    writeFileSync(file, 'file');
    const DATA_DIR = join(file, 'sub');
    expect(() => getAppStore({ DATA_DIR })).toThrow(`Cannot open the store in DATA_DIR=${DATA_DIR}:`);
    expect(getAppStore({ DATA_DIR: directory }).path).toBe(join(directory, STORE_FILE));
  });

  test('getAppStore names DATA_DIR when SQLite cannot open the file', () => {
    writeFileSync(join(directory, STORE_FILE), 'invalid database');
    expect(() => getAppStore({ DATA_DIR: directory })).toThrow(`Cannot open the store in DATA_DIR=${directory}:`);
  });

  (process.getuid?.() === 0 ? test.skip : test)('getAppStore rejects a read-only store at startup', () => {
    getAppStore({ DATA_DIR: directory });
    closeAppStore();
    chmodSync(join(directory, STORE_FILE), 0o444);
    expect(() => getAppStore({ DATA_DIR: directory })).toThrow(/DATA_DIR=/);
  });

  test('describeAppStore names the file and the backup folder, scheduling once and stopping on close', () => {
    const stop = jest.fn();
    const schedule = jest
      .spyOn(maintenance, 'scheduleMaintenance')
      .mockReturnValue({ stop } as unknown as ReturnType<typeof maintenance.scheduleMaintenance>);
    const env = { DATA_DIR: directory, BACKUP_DIR: join(directory, 'backups') };
    const store = getAppStore(env);
    getAppStore(env);
    expect(schedule).toHaveBeenCalledTimes(1);
    expect(schedule).toHaveBeenCalledWith(store, env.BACKUP_DIR);
    expect(describeAppStore()).toBe(`SQLite ${store.path}, backups to ${env.BACKUP_DIR}`);
    closeAppStore();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  test('describeAppStore says when backups are off', () => {
    const store = getAppStore({ DATA_DIR: directory });
    expect(describeAppStore()).toBe(`SQLite ${store.path}, no backups (BACKUP_DIR not set)`);
  });

  describe('in production', () => {
    /**
     * Makes /proc/self/mountinfo list these mount points; other files are read as usual.
     * @param mountPoints - Folders to list as mounted.
     */
    const mountinfo = (...mountPoints: string[]) => {
      const read = fs.readFileSync;
      const text = ['/', ...mountPoints].map((point, i) => `${i} 1 0:1 / ${point} rw - ext4 /dev/sda rw`).join('\n');

      return jest
        .spyOn(fs, 'readFileSync')
        .mockImplementation(((file: fs.PathOrFileDescriptor, ...rest: [never]) =>
          file === '/proc/self/mountinfo' ? text : read(file, ...rest)) as typeof fs.readFileSync);
    };

    test('refuses a DATA_DIR that is not a mounted volume, naming the flag', () => {
      mountinfo();
      expect(() => getAppStore({ NODE_ENV: 'production', DATA_DIR: directory })).toThrow(
        `Cannot open the store in DATA_DIR=${directory}: it is not a mounted volume`,
      );
      expect(() => getAppStore({ NODE_ENV: 'production', DATA_DIR: directory })).toThrow('ALLOW_DATA_IN_CONTAINER=1');
    });

    test('opens a DATA_DIR that is a mount point', () => {
      mountinfo(realpathSync(directory));
      expect(getAppStore({ NODE_ENV: 'production', DATA_DIR: directory }).path).toBe(join(directory, STORE_FILE));
    });

    test('opens any DATA_DIR with ALLOW_DATA_IN_CONTAINER=1', () => {
      const read = mountinfo();
      const env = { NODE_ENV: 'production', DATA_DIR: directory, ALLOW_DATA_IN_CONTAINER: '1' };
      expect(getAppStore(env).path).toBe(join(directory, STORE_FILE));
      expect(read).not.toHaveBeenCalledWith('/proc/self/mountinfo', 'utf8');
    });
  });

  test('isMountPoint matches the exact mount point and decodes escaped spaces', () => {
    const text = '36 35 98:0 / /data rw - ext4 /dev/sda rw\n37 35 98:0 / /my\\040data rw - ext4 /dev/sda rw';
    expect(isMountPoint('/data', text)).toBe(true);
    expect(isMountPoint('/my data', text)).toBe(true);
    expect(isMountPoint('/data/sub', text)).toBe(false);
    expect(isMountPoint('/dat', text)).toBe(false);
  });
});
