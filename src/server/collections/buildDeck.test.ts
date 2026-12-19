import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import type { CollectionCode } from '../../shared/collections';
import type { YearsMap } from '../../shared/years';
import { buildDeck, shuffle } from './buildDeck';
import { loadCollections, savedCodes } from './loadCollections';
import { parseCollectionCsv } from './parseCsv';

const FIXTURES = path.join(__dirname, 'fixtures');
const noShuffle = () => 0.999999;

describe('parseCollectionCsv', () => {
  it('reads quoted commas and doubled quotes, strips the query of a link, counts bad rows', () => {
    const { rows, skipped } = parseCollectionCsv(readFileSync(path.join(FIXTURES, 'aaae0001.csv'), 'utf8'));
    expect(rows.map((row) => [row.spotifyId, row.title, row.year])).toEqual([
      ['AAAAAAAAAAAAAAAAAAAAA1', 'Bad, Bad Leroy Brown', 1973],
      ['AAAAAAAAAAAAAAAAAAAAA2', 'The Whole of the Moon - 2004 Remaster', 1985],
      ['AAAAAAAAAAAAAAAAAAAAA3', 'Say "Yes" Tonight', 1980],
    ]);
    expect(skipped).toBe(2);
  });

  it('reads the column names in any case', () => {
    const csv = 'Artist,TITLE,Year,Spotify\nBand,Song,1999,https://open.spotify.com/track/T1\n';
    expect(parseCollectionCsv(csv).rows).toEqual([{ spotifyId: 'T1', title: 'Song', artist: 'Band', year: 1999 }]);
  });

  it('skips a link that is not a Spotify song link and a year that is not a number', () => {
    const csv =
      'card,artist,title,year,year_source,spotify\n1,A,B,abc,x,https://open.spotify.com/track/T1\n2,A,B,2000,x,https://example.com/x\n';
    expect(parseCollectionCsv(csv)).toEqual({ rows: [], skipped: 2, printed: false });
  });

  it('marks a file as printed only when every row has the year from the card', () => {
    const head = 'card,artist,title,year,year_source,spotify\n';
    const row = (source: string) => `1,A,B,2000,${source},https://open.spotify.com/track/T1\n`;
    expect(parseCollectionCsv(head + row('card') + row('card')).printed).toBe(true);
    expect(parseCollectionCsv(head + row('card') + row('spotify')).printed).toBe(false);
  });
});

describe('parseCollectionCsv edge cases', () => {
  const HEAD = 'card,artist,title,year,year_source,spotify\n';
  const link = (id: string) => `https://open.spotify.com/track/${id}`;

  it('keeps a row with only the Spotify link: title, artist and year are optional', () => {
    const csv = `spotify\n${link('T1')}\n`;
    expect(parseCollectionCsv(csv)).toEqual({
      rows: [{ spotifyId: 'T1', title: '', artist: '', year: undefined }],
      skipped: 0,
      printed: false,
    });
  });

  it('keeps a row with an empty title, artist or year and ignores other columns', () => {
    const csv = `${HEAD.trim()},notes\n1,,Title,2000,x,${link('T1')},a\n2,Artist,,,x,${link('T2')},b\n`;
    expect(parseCollectionCsv(csv).rows).toEqual([
      { spotifyId: 'T1', title: 'Title', artist: '', year: 2000 },
      { spotifyId: 'T2', title: '', artist: 'Artist', year: undefined },
    ]);
  });

  it('skips and counts a row without a Spotify link', () => {
    const csv = `${HEAD}1,A,B,2000,x,\n2,A,B,2000,x,${link('T2')}\n`;
    expect(parseCollectionCsv(csv)).toMatchObject({ rows: [{ spotifyId: 'T2' }], skipped: 1 });
  });

  it('counts a song repeated in one file once', () => {
    const csv = `${HEAD}1,A,B,2000,x,${link('T1')}\n2,A,B,2000,x,${link('T1')}\n`;
    expect(parseCollectionCsv(csv)).toMatchObject({
      rows: [{ spotifyId: 'T1', title: 'B', artist: 'A', year: 2000 }],
      skipped: 0,
    });
  });
});

describe('loadCollections', () => {
  it('marks only the collection with a malformed file as broken', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'collections-'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      writeFileSync(path.join(dir, 'aaae0001.csv'), 'card,artist,title,year,year_source,spotify\n1,"A,B,2000,x,y\n');
      writeFileSync(path.join(dir, 'aaae0002.csv'), readFileSync(path.join(FIXTURES, 'aaae0002.csv')));
      const { collections } = await loadCollections(dir);
      expect(collections.find((e) => e.code === 'aaae0001')).toMatchObject({
        available: false,
        broken: true,
        rows: [],
      });
      expect(collections.find((e) => e.code === 'aaae0002')).toMatchObject({ available: true, broken: false });
      expect(error).toHaveBeenCalledTimes(1);
    } finally {
      error.mockRestore();
      rmSync(dir, { recursive: true });
    }
  });

  it('reads every CSV of the folder with the name, colour, icon and order of its .json', async () => {
    const { folderFound, collections } = await loadCollections(FIXTURES);
    expect(folderFound).toBe(true);
    expect(collections.map((e) => [e.code, e.name, e.color, e.icon, e.printed, e.rows.length, e.skipped])).toEqual([
      ['aaae0001', 'Original', '#FFD23F', 'vinyl', true, 3, 2],
      ['aaae0002', 'Original 2nd edition', '#DBC8A6', 'vinyl', false, 2, 2],
      ['aaae0004', 'Summer Party', '#FFA43A', 'sun', true, 10, 0],
    ]);
  });

  it('gives two files with the same start of the name two collections', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'collections-'));

    try {
      const csv = readFileSync(path.join(FIXTURES, 'aaae0002.csv'));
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
    const csv = readFileSync(path.join(FIXTURES, 'aaae0002.csv'));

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

describe('buildDeck', () => {
  it('merges the picked collections, keeps each song once and lets the first collection win', async () => {
    const { collections } = await loadCollections(FIXTURES);
    const { cards, skipped } = buildDeck(collections, ['aaae0001', 'aaae0002', 'aaae0004'], noShuffle);
    const ids = cards.map((card) => card.spotifyId).sort();
    expect(ids).toEqual([...new Set(ids)]);
    expect(ids).toHaveLength(13);
    const moon = cards.find((card) => card.spotifyId === 'AAAAAAAAAAAAAAAAAAAAA2');
    expect(moon).toMatchObject({
      title: 'The Whole of the Moon - 2004 Remaster',
      year: 1985,
      collections: ['aaae0001', 'aaae0002'],
    });
    expect(skipped).toBe(4);
  });

  it('ignores the collections that are not picked', async () => {
    const { collections } = await loadCollections(FIXTURES);
    const { cards, skipped } = buildDeck(collections, ['aaae0004'], noShuffle);
    expect(cards).toHaveLength(10);
    expect(skipped).toBe(0);
  });

  it('shuffles with the given random function (Fisher-Yates) and a new order for each call', async () => {
    const { collections } = await loadCollections(FIXTURES);
    const picked = ['aaae0001', 'aaae0002', 'aaae0004'] as const;
    const kept = buildDeck(collections, [...picked], noShuffle).cards.map((c) => c.spotifyId);
    const first = buildDeck(collections, [...picked], () => 0).cards.map((c) => c.spotifyId);
    expect(first).not.toEqual(kept);
    expect([...first].sort()).toEqual([...kept].sort());
    const seen = new Set(
      Array.from({ length: 30 }, () =>
        buildDeck(collections, [...picked], Math.random)
          .cards.map((c) => c.spotifyId)
          .join(),
      ),
    );
    expect(seen.size).toBeGreaterThan(1);
  });

  it('leaves out the switched-off songs', async () => {
    const { collections } = await loadCollections(FIXTURES);
    const gone = 'AAAAAAAAAAAAAAAAAAAAA2';
    const all = buildDeck(collections, ['aaae0001', 'aaae0002'], noShuffle).cards;
    const { cards } = buildDeck(collections, ['aaae0001', 'aaae0002'], noShuffle, {}, [gone]);

    expect(all.some((card) => card.spotifyId === gone)).toBe(true);
    expect(cards.some((card) => card.spotifyId === gone)).toBe(false);
    expect(cards).toHaveLength(all.length - 1);
  });

  describe('years', () => {
    const KOMBI = 'BBBBBBBBBBBBBBBBBBBBB1';

    const yearOf = async (years: YearsMap, picked: CollectionCode[] = ['aaae0002']): Promise<number | undefined> => {
      const { collections } = await loadCollections(FIXTURES);

      return buildDeck(collections, picked, noShuffle, years).cards.find((c) => c.spotifyId === KOMBI)?.year;
    };

    it('uses the collection year of a song that has no entry or an unsure one', async () => {
      expect(await yearOf({})).toBe(1984);
      expect(
        await yearOf({
          [KOMBI]: {
            collectionYear: 1984,
            originalYear: 1990,
            year: 1984,
            status: 'unsure',
            reason: 'later-than-collection',
          },
        }),
      ).toBe(1984);
    });

    it('uses the MusicBrainz year when it is ok and the hand fix over everything', async () => {
      expect(await yearOf({ [KOMBI]: { collectionYear: 1984, originalYear: 1979, year: 1979, status: 'ok' } })).toBe(
        1979,
      );
      expect(await yearOf({ [KOMBI]: { collectionYear: 1984, originalYear: 1979, year: 1981, status: 'fixed' } })).toBe(
        1981,
      );
    });

    it('keeps the printed year of a song that a Spotify collection lists first', async () => {
      const { collections } = await loadCollections(FIXTURES);
      const moon = 'AAAAAAAAAAAAAAAAAAAAA2';
      const years: YearsMap = { [moon]: { collectionYear: 1984, originalYear: 1970, year: 1970, status: 'ok' } };
      const { cards } = buildDeck(collections, ['aaae0002'], noShuffle, years);
      expect(cards.find((c) => c.spotifyId === moon)?.year).toBe(1985);
    });
  });

  it('shuffle does not change its input', () => {
    const input = [1, 2, 3, 4];
    expect(shuffle(input, () => 0)).toHaveLength(4);
    expect(input).toEqual([1, 2, 3, 4]);
  });
});
