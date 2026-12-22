import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { buildDeck, shuffle } from './buildDeck';
import { loadCollections, savedCodes } from './loadCollections';
import { mergeRepeats, parseCollectionRows } from './parseCsv';

const FIXTURES = path.join(__dirname, 'fixtures');
const noShuffle = () => 0.999999;

describe('parseCollectionRows', () => {
  it('reads quoted commas and doubled quotes, strips the query of a link, counts bad rows', () => {
    const { rows, skipped } = parseCollectionRows(readFileSync(path.join(FIXTURES, 'fx-oldies.csv'), 'utf8'));
    expect(rows.map((row) => [row.spotifyId, row.title, row.year])).toEqual([
      ['AAAAAAAAAAAAAAAAAAAAA1', 'Bad, Bad Leroy Brown', 1973],
      ['AAAAAAAAAAAAAAAAAAAAA2', 'The Whole of the Moon - 2004 Remaster', 1985],
      ['AAAAAAAAAAAAAAAAAAAAA3', 'Say "Yes" Tonight', 1980],
    ]);
    expect(skipped).toBe(2);
  });

  it('reads the column names in any case', () => {
    const csv = 'Artist,TITLE,Year,Spotify\nBand,Song,1999,https://open.spotify.com/track/T1\n';
    expect(parseCollectionRows(csv).rows).toEqual([
      {
        spotifyId: 'T1',
        title: 'Song',
        artist: 'Band',
        year: 1999,
        yearStatus: undefined,
      },
    ]);
  });

  it('skips a link that is not a Spotify song link and a year that is not a number', () => {
    const csv =
      'artist,title,year,spotify\nA,B,abc,https://open.spotify.com/track/T1\nA,B,2000,https://example.com/x\n';
    expect(parseCollectionRows(csv)).toEqual({ rows: [], skipped: 2, skippedConfirmed: [] });
  });
});

describe('parseCollectionRows edge cases', () => {
  const HEAD = 'artist,title,year,spotify\n';
  const link = (id: string) => `https://open.spotify.com/track/${id}`;

  it('keeps a row with only the Spotify link: title, artist and year are optional', () => {
    const csv = `spotify\n${link('T1')}\n`;
    expect(parseCollectionRows(csv)).toEqual({
      rows: [
        {
          spotifyId: 'T1',
          title: '',
          artist: '',
          year: undefined,
          yearStatus: undefined,
        },
      ],
      skipped: 0,
      skippedConfirmed: [],
    });
  });

  it('keeps a row with an empty title, artist or year and ignores other columns', () => {
    const csv = `${HEAD.trim()},notes\n,Title,2000,${link('T1')},a\nArtist,,,${link('T2')},b\n`;
    expect(parseCollectionRows(csv).rows).toEqual([
      {
        spotifyId: 'T1',
        title: 'Title',
        artist: '',
        year: 2000,
        yearStatus: undefined,
      },
      {
        spotifyId: 'T2',
        title: '',
        artist: 'Artist',
        year: undefined,
        yearStatus: undefined,
      },
    ]);
  });

  it('skips and counts a row without a Spotify link', () => {
    const csv = `${HEAD}A,B,2000,\nA,B,2000,${link('T2')}\n`;
    expect(parseCollectionRows(csv)).toMatchObject({ rows: [{ spotifyId: 'T2' }], skipped: 1 });
  });

  it('counts a song repeated in one file once', () => {
    const csv = `${HEAD}A,B,2000,${link('T1')}\nA,B,2000,${link('T1')}\n`;
    expect(mergeRepeats(parseCollectionRows(csv).rows)).toMatchObject([
      { spotifyId: 'T1', title: 'B', artist: 'A', year: 2000 },
    ]);
  });
});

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

describe('buildDeck', () => {
  it('merges the picked collections, keeps each song once and lets the first collection win', async () => {
    const { collections } = await loadCollections(FIXTURES);
    const { cards, skipped } = buildDeck(collections, ['fx-oldies', 'fx-mixed', 'fx-sunny'], noShuffle);
    const ids = cards.map((card) => card.spotifyId).sort();
    expect(ids).toEqual([...new Set(ids)]);
    expect(ids).toHaveLength(13);
    const moon = cards.find((card) => card.spotifyId === 'AAAAAAAAAAAAAAAAAAAAA2');
    expect(moon).toMatchObject({
      title: 'The Whole of the Moon - 2004 Remaster',
      year: 1985,
      collections: ['fx-oldies', 'fx-mixed'],
    });
    expect(skipped).toBe(4);
  });

  it('ignores the collections that are not picked', async () => {
    const { collections } = await loadCollections(FIXTURES);
    const { cards, skipped } = buildDeck(collections, ['fx-sunny'], noShuffle);
    expect(cards).toHaveLength(10);
    expect(skipped).toBe(0);
  });

  it('shuffles with the given random function (Fisher-Yates) and a new order for each call', async () => {
    const { collections } = await loadCollections(FIXTURES);
    const picked = ['fx-oldies', 'fx-mixed', 'fx-sunny'] as const;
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
    const all = buildDeck(collections, ['fx-oldies', 'fx-mixed'], noShuffle).cards;
    const { cards } = buildDeck(collections, ['fx-oldies', 'fx-mixed'], noShuffle, [gone]);

    expect(all.some((card) => card.spotifyId === gone)).toBe(true);
    expect(cards.some((card) => card.spotifyId === gone)).toBe(false);
    expect(cards).toHaveLength(all.length - 1);
  });

  describe('years', () => {
    it('uses the year of the collection file', async () => {
      const { collections } = await loadCollections(FIXTURES);
      const { cards } = buildDeck(collections, ['fx-mixed'], noShuffle);

      expect(cards.find((c) => c.spotifyId === 'BBBBBBBBBBBBBBBBBBBBB1')?.year).toBe(1984);
    });

    const link = (id: string): string => `https://open.spotify.com/track/${id}`;

    const yearInDeckOfFirstFile = async (first: string, ...others: string[]): Promise<number | undefined> => {
      const dir = mkdtempSync(path.join(tmpdir(), 'song-years-'));

      try {
        [first, ...others].forEach((rows, index) =>
          writeFileSync(path.join(dir, `file-${index}.csv`), `artist,title,year,spotify,status,year_source\n${rows}`),
        );
        const { collections } = await loadCollections(dir);

        return buildDeck(collections, ['file-0'], noShuffle).cards[0]?.year;
      } finally {
        rmSync(dir, { recursive: true });
      }
    };

    it('takes the earliest year of a song in all files, also in the files that are not picked', async () => {
      expect(await yearInDeckOfFirstFile(`A,B,1990,${link('T1')}\n`, `A,B,1984,${link('T1')}\n`)).toBe(1984);
      expect(await yearInDeckOfFirstFile(`A,B,1984,${link('T1')}\n`, `A,B,1990,${link('T1')}\n`)).toBe(1984);
    });

    it('takes a confirmed year before an earlier year without a status', async () => {
      expect(await yearInDeckOfFirstFile(`A,B,1984,${link('T1')}\n`, `A,B,1990,${link('T1')},confirmed\n`)).toBe(1990);
    });

    it.each([
      ['confirmed', 'auto-confirmed'],
      ['auto-confirmed', 'to-confirm'],
      ['to-confirm', ''],
    ])('takes a year with the status "%s" before an earlier year with the status "%s"', async (stronger, weaker) => {
      expect(
        await yearInDeckOfFirstFile(`A,B,1984,${link('T1')},${weaker}\n`, `A,B,1990,${link('T1')},${stronger}\n`),
      ).toBe(1990);
    });

    it('reads an unknown status as "not checked"', async () => {
      expect(await yearInDeckOfFirstFile(`A,B,1984,${link('T1')}\n`, `A,B,1990,${link('T1')},yes\n`)).toBe(1984);
    });

    it('takes the earliest of two confirmed years', async () => {
      expect(
        await yearInDeckOfFirstFile(
          `A,B,1995,${link('T1')},confirmed\n`,
          `A,B,1990,${link('T1')},confirmed\n`,
          `A,B,1980,${link('T1')}\n`,
        ),
      ).toBe(1990);
    });

    it('follows the same rule for a song repeated in one file', async () => {
      expect(await yearInDeckOfFirstFile(`A,B,1990,${link('T1')}\nA,B,1984,${link('T1')}\n`)).toBe(1984);
      expect(await yearInDeckOfFirstFile(`A,B,1984,${link('T1')}\nA,B,1990,${link('T1')},confirmed\n`)).toBe(1990);
    });

    it('takes the year of another file when a row has none, also when that row is confirmed', async () => {
      expect(await yearInDeckOfFirstFile(`A,B,,${link('T1')},confirmed\n`, `A,B,1984,${link('T1')}\n`)).toBe(1984);
    });

    it('ignores the year_source column', async () => {
      expect(await yearInDeckOfFirstFile(`A,B,1990,${link('T1')},,card\n`, `A,B,1984,${link('T1')},,spotify\n`)).toBe(
        1984,
      );
    });
  });

  it('shuffle does not change its input', () => {
    const input = [1, 2, 3, 4];
    expect(shuffle(input, () => 0)).toHaveLength(4);
    expect(input).toEqual([1, 2, 3, 4]);
  });
});
