import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { writeConfirmedYear } from '../collections/confirmedYear';
import { KvStore } from '../core';
import { readSavedData, SAVED_RENAMES } from '../core/kv/savedData';
import { moveFixedYears } from './moveFixedYears';

const link = (id: string): string => `https://open.spotify.com/track/${id}`;
const CSV = `artist,title,year,spotify\nA,One,1980,${link('T1')}\nB,Two,1990,${link('T2')}\n`;

describe('moveFixedYears', () => {
  let dir: string;
  let store: KvStore;
  let log: jest.Mock;

  const file = (): string => readFileSync(path.join(dir, 'songs.csv'), 'utf8');

  const savedYears = async (): Promise<unknown> => {
    const saved = await store.get('years');

    return saved && readSavedData(saved.value, SAVED_RENAMES.years);
  };

  const UNMATCHED = { T9: { year: 2001, status: 'fixed' } };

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

  it('writes each Fixed year into its CSV row with `confirmed`, and keeps only the Fixed years it did not write', async () => {
    await moveFixedYears({ store, dir, log });

    expect(file()).toBe(
      `artist,title,year,spotify,status\nA,One,1978,${link('T1')},confirmed\nB,Two,1990,${link('T2')}\n`,
    );
    expect(await savedYears()).toEqual(UNMATCHED);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('T9'));
  });

  it('deletes the key with its Original years when it wrote every Fixed year', async () => {
    writeFileSync(path.join(dir, 'more.csv'), `year,spotify\n2000,${link('T9')}\n`);
    await moveFixedYears({ store, dir, log });

    expect(readFileSync(path.join(dir, 'more.csv'), 'utf8')).toBe(
      `year,spotify,status\n2001,${link('T9')},confirmed\n`,
    );
    expect(await store.get('years')).toBeNull();
  });

  it('is safe to run again', async () => {
    await moveFixedYears({ store, dir, log });
    const moved = file();
    await moveFixedYears({ store, dir, log });

    expect(file()).toBe(moved);
    expect(await savedYears()).toEqual(UNMATCHED);
  });

  it('keeps the whole key and writes nothing when the folder has no collection file', async () => {
    rmSync(path.join(dir, 'songs.csv'));
    const before = await store.get('years');
    await moveFixedYears({ store, dir, log });

    expect(await store.get('years')).toEqual(before);
    expect(readdirSync(dir)).toEqual([]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('no collection file'));
  });

  it('keeps the whole key when the folder is missing', async () => {
    const before = await store.get('years');
    await moveFixedYears({ store, dir: path.join(dir, 'missing'), log });

    expect(await store.get('years')).toEqual(before);
  });

  it('keeps the key and logs the reason when the folder is read only, and moves on a later run', async () => {
    chmodSync(dir, 0o555);
    await moveFixedYears({ store, dir, log });

    expect(file()).toBe(CSV);
    expect(await store.get('years')).not.toBeNull();
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/EACCES|EROFS|EPERM/));

    chmodSync(dir, 0o755);
    await moveFixedYears({ store, dir, log });

    expect(file()).toContain(`A,One,1978,${link('T1')},confirmed`);
    expect(await savedYears()).toEqual(UNMATCHED);
  });

  it('keeps the newer year of the host when a move that failed on another song runs again', async () => {
    const more = path.join(dir, 'more.csv');
    writeFileSync(more, `year,spotify\n2000,${link('T9')},my note\n`);
    await moveFixedYears({ store, dir, log });
    expect(await store.get('years')).not.toBeNull();
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/more\.csv.*Line 2/));

    await writeConfirmedYear({ dir, spotifyId: 'T1', year: 1977 });
    writeFileSync(more, `year,spotify\n2000,${link('T9')}\n`);
    await moveFixedYears({ store, dir, log });

    expect(file()).toContain(`A,One,1977,${link('T1')},confirmed`);
    expect(readFileSync(more, 'utf8')).toContain(`2001,${link('T9')},confirmed`);
    expect(await store.get('years')).toBeNull();
  });

  it('keeps the year that the host saves while the move runs', async () => {
    writeFileSync(path.join(dir, 'more.csv'), `year,spotify\n2000,${link('T9')}\n`);
    const move = moveFixedYears({ store, dir, log });
    await Promise.all([
      move,
      writeConfirmedYear({ dir, spotifyId: 'T1', year: 1977 }),
      writeConfirmedYear({ dir, spotifyId: 'T9', year: 1999 }),
    ]);

    expect(file()).toContain(`A,One,1977,${link('T1')},confirmed`);
    expect(readFileSync(path.join(dir, 'more.csv'), 'utf8')).toContain(`1999,${link('T9')},confirmed`);
    expect(await store.get('years')).toBeNull();
  });

  it('does not count a `confirmed` row without a year as a newer year', async () => {
    writeFileSync(path.join(dir, 'songs.csv'), `year,status,spotify\n,confirmed,${link('T1')}\n`);
    await moveFixedYears({ store, dir, log });

    expect(file()).toBe(`year,status,spotify\n1978,confirmed,${link('T1')}\n`);
  });

  it('does nothing without the key', async () => {
    await store.delete('years');
    await moveFixedYears({ store, dir, log });

    expect(file()).toBe(CSV);
    expect(log).not.toHaveBeenCalled();
  });
});
