import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { loadCollections, savedCodes } from './loadCollections';

const FIXTURES = path.join(__dirname, 'fixtures');

describe('loadCollections', () => {
  it('marks only the collection with a malformed file as broken', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'collections-'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      writeFileSync(path.join(dir, 'fx-oldies.csv'), 'artist,title,year,spotify\n"A,B,2000,y\n');
      writeFileSync(path.join(dir, 'fx-mixed.csv'), readFileSync(path.join(FIXTURES, 'fx-mixed.csv')));
      const { collections } = await loadCollections(dir);
      expect(collections.find((e) => e.code === 'fx-oldies')).toMatchObject({
        available: false,
        broken: true,
        rows: [],
      });
      expect(collections.find((e) => e.code === 'fx-mixed')).toMatchObject({ available: true, broken: false });
      expect(error).toHaveBeenCalledTimes(1);
    } finally {
      error.mockRestore();
      rmSync(dir, { recursive: true });
    }
  });

  it('reads every CSV of the folder with the name, colour, icon and order of its .json', async () => {
    const { folderFound, collections } = await loadCollections(FIXTURES);
    expect(folderFound).toBe(true);
    expect(collections.map((e) => [e.code, e.name, e.color, e.icon, e.rows.length, e.skipped])).toEqual([
      ['fx-oldies', 'Oldies', '#FFD23F', 'vinyl', 3, 2],
      ['fx-mixed', 'Mixed', '#DBC8A6', 'vinyl', 2, 2],
      ['fx-sunny', 'Sunny Days', '#FFA43A', 'sun', 10, 0],
    ]);
  });

  it('gives two files with the same start of the name two collections', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'collections-'));

    try {
      const csv = readFileSync(path.join(FIXTURES, 'fx-mixed.csv'));
      writeFileSync(path.join(dir, 'my-rock.csv'), csv);
      writeFileSync(path.join(dir, 'my-pop.csv'), csv);
      const { collections } = await loadCollections(dir);
      expect(collections.map((e) => e.code)).toEqual(['my-pop', 'my-rock']);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it('maps a saved code (the old file name start) to the collection of that file', () => {
    const collections = [{ code: 'my-pop' }, { code: 'my-rock' }, { code: 'plain' }];
    expect(savedCodes(['my', 'plain', 'my-rock', 'gone'], collections)).toEqual(['my-pop', 'plain', 'my-rock', 'gone']);
  });

  it('falls back to the file name for a missing or bad .json and sorts by order', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'collections-'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const csv = readFileSync(path.join(FIXTURES, 'fx-mixed.csv'));

    try {
      writeFileSync(path.join(dir, 'a1-plain.csv'), csv);
      writeFileSync(path.join(dir, 'b2-bad.csv'), csv);
      writeFileSync(path.join(dir, 'b2-bad.json'), '{ "name": "Bad", "color": "red" }');
      writeFileSync(path.join(dir, 'c3-first.csv'), csv);
      writeFileSync(path.join(dir, 'c3-first.json'), '{ "name": "First 🇵🇱 🇬🇧", "order": 1 }');
      writeFileSync(path.join(dir, 'notes.txt'), 'not a deck');
      const { collections } = await loadCollections(dir);
      expect(collections.map((e) => [e.code, e.name, e.color, e.icon])).toEqual([
        ['c3-first', 'First 🇵🇱 🇬🇧', '#B8B8C8', 'disc'],
        ['a1-plain', 'a1-plain', '#B8B8C8', 'disc'],
        ['b2-bad', 'b2-bad', '#B8B8C8', 'disc'],
      ]);
      expect(error).toHaveBeenCalledTimes(1);
    } finally {
      error.mockRestore();
      rmSync(dir, { recursive: true });
    }
  });

  it('reports a missing folder without throwing', async () => {
    const { folderFound, collections } = await loadCollections(path.join(FIXTURES, 'nope'));
    expect(folderFound).toBe(false);
    expect(collections).toEqual([]);
  });
});
