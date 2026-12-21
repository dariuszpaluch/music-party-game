import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { KvStore } from '../core';
import { moveFixedYears } from './moveFixedYears';

const link = (id: string): string => `https://open.spotify.com/track/${id}`;
const CSV = `artist,title,year,spotify\nA,One,1980,${link('T1')}\nB,Two,1990,${link('T2')}\n`;

describe('moveFixedYears', () => {
  let dir: string;
  let store: KvStore;
  let log: jest.Mock;

  const file = (): string => readFileSync(path.join(dir, 'songs.csv'), 'utf8');

  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'move-years-'));
    writeFileSync(path.join(dir, 'songs.csv'), CSV);
    store = new KvStore(':memory:');
    log = jest.fn();
    await store.put('years', {
      dataVersion: 1,
      data: {
        T1: {
          collectionYear: 1980,
          originalYear: 1979,
          year: 1978,
          status: 'fixed',
        },
        T2: {
          collectionYear: 1990,
          originalYear: 1985,
          year: 1985,
          status: 'ok',
        },
        T9: { collectionYear: 2000, year: 2001, status: 'fixed' },
      },
    });
  });

  afterEach(() => {
    chmodSync(dir, 0o755);
    rmSync(dir, { recursive: true, force: true });
    store.close();
  });

  it('writes each Fixed year into its CSV row with the mark, then deletes the key with its Original years', async () => {
    await moveFixedYears({ store, dir, log });

    expect(file()).toBe(
      `artist,title,year,spotify,year_checked\nA,One,1978,${link('T1')},yes\nB,Two,1990,${link('T2')}\n`,
    );
    expect(await store.get('years')).toBeNull();
  });

  it('is safe to run again', async () => {
    await moveFixedYears({ store, dir, log });
    const moved = file();
    await moveFixedYears({ store, dir, log });

    expect(file()).toBe(moved);
  });

  it('keeps the key and logs the reason when the folder is read only, and moves on a later run', async () => {
    chmodSync(dir, 0o555);
    await moveFixedYears({ store, dir, log });

    expect(file()).toBe(CSV);
    expect(await store.get('years')).not.toBeNull();
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/EACCES|EROFS|EPERM/));

    chmodSync(dir, 0o755);
    await moveFixedYears({ store, dir, log });

    expect(file()).toContain(`A,One,1978,${link('T1')},yes`);
    expect(await store.get('years')).toBeNull();
  });

  it('does nothing without the key', async () => {
    await store.delete('years');
    await moveFixedYears({ store, dir, log });

    expect(file()).toBe(CSV);
    expect(log).not.toHaveBeenCalled();
  });
});
