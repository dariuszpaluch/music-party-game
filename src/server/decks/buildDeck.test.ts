import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import type { EditionCode } from '../../shared/decks';
import type { YearsMap } from '../../shared/years';
import { buildDeck, shuffle } from './buildDeck';
import { loadEditions, savedCodes } from './loadEditions';
import { parseEditionCsv } from './parseCsv';

const FIXTURES = path.join(__dirname, 'fixtures');
const noShuffle = () => 0.999999;

describe('parseEditionCsv', () => {
  it('reads quoted commas and doubled quotes, strips the query of a link, counts bad rows', () => {
    const { rows, skipped } = parseEditionCsv(readFileSync(path.join(FIXTURES, 'aaae0001.csv'), 'utf8'));
    expect(rows.map((row) => [row.trackId, row.title, row.year])).toEqual([
      ['AAAAAAAAAAAAAAAAAAAAA1', 'Bad, Bad Leroy Brown', 1973],
      ['AAAAAAAAAAAAAAAAAAAAA2', 'The Whole of the Moon - 2004 Remaster', 1985],
      ['AAAAAAAAAAAAAAAAAAAAA3', 'Say "Yes" Tonight', 1980],
    ]);
    expect(skipped).toBe(2);
  });

  it('reads the column names in any case', () => {
    const csv = 'Artist,TITLE,Year,Spotify\nBand,Song,1999,https://open.spotify.com/track/T1\n';
    expect(parseEditionCsv(csv).rows).toEqual([{ trackId: 'T1', title: 'Song', artist: 'Band', year: 1999 }]);
  });

  it('skips a link that is not a Spotify track and a year that is not a number', () => {
    const csv =
      'card,artist,title,year,year_source,spotify\n1,A,B,abc,x,https://open.spotify.com/track/T1\n2,A,B,2000,x,https://example.com/x\n';
    expect(parseEditionCsv(csv)).toEqual({ rows: [], skipped: 2, printed: false });
  });

  it('marks a file as printed only when every row has the year from the card', () => {
    const head = 'card,artist,title,year,year_source,spotify\n';
    const row = (source: string) => `1,A,B,2000,${source},https://open.spotify.com/track/T1\n`;
    expect(parseEditionCsv(head + row('card') + row('card')).printed).toBe(true);
    expect(parseEditionCsv(head + row('card') + row('spotify')).printed).toBe(false);
  });
});

describe('parseEditionCsv edge cases', () => {
  const HEAD = 'card,artist,title,year,year_source,spotify\n';
  const link = (id: string) => `https://open.spotify.com/track/${id}`;

  it('keeps a row with only the Spotify link: title, artist and year are optional', () => {
    const csv = `spotify\n${link('T1')}\n`;
    expect(parseEditionCsv(csv)).toEqual({
      rows: [{ trackId: 'T1', title: '', artist: '', year: undefined }],
      skipped: 0,
      printed: false,
    });
  });

  it('keeps a row with an empty title, artist or year and ignores other columns', () => {
    const csv = `${HEAD.trim()},notes\n1,,Title,2000,x,${link('T1')},a\n2,Artist,,,x,${link('T2')},b\n`;
    expect(parseEditionCsv(csv).rows).toEqual([
      { trackId: 'T1', title: 'Title', artist: '', year: 2000 },
      { trackId: 'T2', title: '', artist: 'Artist', year: undefined },
    ]);
  });

  it('skips and counts a row without a Spotify link', () => {
    const csv = `${HEAD}1,A,B,2000,x,\n2,A,B,2000,x,${link('T2')}\n`;
    expect(parseEditionCsv(csv)).toMatchObject({ rows: [{ trackId: 'T2' }], skipped: 1 });
  });

  it('counts a track repeated in one file once', () => {
    const csv = `${HEAD}1,A,B,2000,x,${link('T1')}\n2,A,B,2000,x,${link('T1')}\n`;
    expect(parseEditionCsv(csv)).toMatchObject({
      rows: [{ trackId: 'T1', title: 'B', artist: 'A', year: 2000 }],
      skipped: 0,
    });
  });
});

describe('loadEditions', () => {
  it('marks only the edition with a malformed file as broken', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'decks-'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    try {
      writeFileSync(path.join(dir, 'aaae0001.csv'), 'card,artist,title,year,year_source,spotify\n1,"A,B,2000,x,y\n');
      writeFileSync(path.join(dir, 'aaae0002.csv'), readFileSync(path.join(FIXTURES, 'aaae0002.csv')));
      const { editions } = await loadEditions(dir);
      expect(editions.find((e) => e.code === 'aaae0001')).toMatchObject({ available: false, broken: true, rows: [] });
      expect(editions.find((e) => e.code === 'aaae0002')).toMatchObject({ available: true, broken: false });
      expect(error).toHaveBeenCalledTimes(1);
    } finally {
      error.mockRestore();
      rmSync(dir, { recursive: true });
    }
  });

  it('reads every CSV of the folder with the name, colour, icon and order of its .json', async () => {
    const { folderFound, editions } = await loadEditions(FIXTURES);
    expect(folderFound).toBe(true);
    expect(editions.map((e) => [e.code, e.name, e.color, e.icon, e.printed, e.rows.length, e.skipped])).toEqual([
      ['aaae0001', 'Original', '#FFD23F', 'vinyl', true, 3, 2],
      ['aaae0002', 'Original 2nd edition', '#DBC8A6', 'vinyl', false, 2, 2],
      ['aaae0004', 'Summer Party', '#FFA43A', 'sun', true, 10, 0],
    ]);
  });

  it('gives two files with the same start of the name two editions', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'decks-'));

    try {
      const csv = readFileSync(path.join(FIXTURES, 'aaae0002.csv'));
      writeFileSync(path.join(dir, 'my-rock.csv'), csv);
      writeFileSync(path.join(dir, 'my-pop.csv'), csv);
      const { editions } = await loadEditions(dir);
      expect(editions.map((e) => e.code)).toEqual(['my-pop', 'my-rock']);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it('maps a saved code (the old file name start) to the edition of that file', () => {
    const editions = [{ code: 'my-pop' }, { code: 'my-rock' }, { code: 'plain' }];
    expect(savedCodes(['my', 'plain', 'my-rock', 'gone'], editions)).toEqual(['my-pop', 'plain', 'my-rock', 'gone']);
  });

  it('falls back to the file name for a missing or bad .json and sorts by order', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'decks-'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const csv = readFileSync(path.join(FIXTURES, 'aaae0002.csv'));

    try {
      writeFileSync(path.join(dir, 'a1-plain.csv'), csv);
      writeFileSync(path.join(dir, 'b2-bad.csv'), csv);
      writeFileSync(path.join(dir, 'b2-bad.json'), '{ "name": "Bad", "color": "red" }');
      writeFileSync(path.join(dir, 'c3-first.csv'), csv);
      writeFileSync(path.join(dir, 'c3-first.json'), '{ "name": "First 🇵🇱 🇬🇧", "order": 1 }');
      writeFileSync(path.join(dir, 'notes.txt'), 'not a deck');
      const { editions } = await loadEditions(dir);
      expect(editions.map((e) => [e.code, e.name, e.color, e.icon])).toEqual([
        ['c3-first', 'First 🇵🇱 🇬🇧', '#B8B8C8', 'disc'],
        ['a1-plain', 'a1-plain', '#B8B8C8', 'disc'],
        ['b2-bad', 'b2-bad', '#B8B8C8', 'disc'],
      ]);
      // The bad .json
      expect(error).toHaveBeenCalledTimes(1);
    } finally {
      error.mockRestore();
      rmSync(dir, { recursive: true });
    }
  });

  it('reports a missing folder without throwing', async () => {
    const { folderFound, editions } = await loadEditions(path.join(FIXTURES, 'nope'));
    expect(folderFound).toBe(false);
    expect(editions).toEqual([]);
  });
});

describe('buildDeck', () => {
  it('merges the picked editions, keeps each track once and lets the first edition win', async () => {
    const { editions } = await loadEditions(FIXTURES);
    const { cards, skipped } = buildDeck(editions, ['aaae0001', 'aaae0002', 'aaae0004'], noShuffle);
    const ids = cards.map((card) => card.trackId).sort();
    expect(ids).toEqual([...new Set(ids)]);
    expect(ids).toHaveLength(13);
    const moon = cards.find((card) => card.trackId === 'AAAAAAAAAAAAAAAAAAAAA2');
    expect(moon).toMatchObject({
      title: 'The Whole of the Moon - 2004 Remaster',
      year: 1985,
      editions: ['aaae0001', 'aaae0002'],
    });
    expect(skipped).toBe(4);
  });

  it('ignores the editions that are not picked', async () => {
    const { editions } = await loadEditions(FIXTURES);
    const { cards, skipped } = buildDeck(editions, ['aaae0004'], noShuffle);
    expect(cards).toHaveLength(10);
    expect(skipped).toBe(0);
  });

  it('shuffles with the given random function (Fisher-Yates) and a new order for each call', async () => {
    const { editions } = await loadEditions(FIXTURES);
    const picked = ['aaae0001', 'aaae0002', 'aaae0004'] as const;
    const kept = buildDeck(editions, [...picked], noShuffle).cards.map((c) => c.trackId);
    const first = buildDeck(editions, [...picked], () => 0).cards.map((c) => c.trackId);
    expect(first).not.toEqual(kept);
    expect([...first].sort()).toEqual([...kept].sort());
    const seen = new Set(
      Array.from({ length: 30 }, () =>
        buildDeck(editions, [...picked], Math.random)
          .cards.map((c) => c.trackId)
          .join(),
      ),
    );
    expect(seen.size).toBeGreaterThan(1);
  });

  it('leaves out the disabled songs', async () => {
    const { editions } = await loadEditions(FIXTURES);
    const gone = 'AAAAAAAAAAAAAAAAAAAAA2';
    const all = buildDeck(editions, ['aaae0001', 'aaae0002'], noShuffle).cards;
    const { cards } = buildDeck(editions, ['aaae0001', 'aaae0002'], noShuffle, {}, [gone]);

    expect(all.some((card) => card.trackId === gone)).toBe(true);
    expect(cards.some((card) => card.trackId === gone)).toBe(false);
    expect(cards).toHaveLength(all.length - 1);
  });

  describe('years', () => {
    const KOMBI = 'BBBBBBBBBBBBBBBBBBBBB1';

    const yearOf = async (years: YearsMap, picked: EditionCode[] = ['aaae0002']): Promise<number | undefined> => {
      const { editions } = await loadEditions(FIXTURES);

      return buildDeck(editions, picked, noShuffle, years).cards.find((c) => c.trackId === KOMBI)?.year;
    };

    it('uses the CSV year of a track that has no entry or an unsure one', async () => {
      expect(await yearOf({})).toBe(1984);
      expect(
        await yearOf({
          [KOMBI]: { csvYear: 1984, mbYear: 1990, year: 1984, status: 'unsure', reason: 'later-than-csv' },
        }),
      ).toBe(1984);
    });

    it('uses the MusicBrainz year when it is ok and the hand fix over everything', async () => {
      expect(await yearOf({ [KOMBI]: { csvYear: 1984, mbYear: 1979, year: 1979, status: 'ok' } })).toBe(1979);
      expect(await yearOf({ [KOMBI]: { csvYear: 1984, mbYear: 1979, year: 1981, status: 'fixed' } })).toBe(1981);
    });

    it('keeps the printed year of a track that a Spotify edition lists first', async () => {
      const { editions } = await loadEditions(FIXTURES);
      const moon = 'AAAAAAAAAAAAAAAAAAAAA2';
      const years: YearsMap = { [moon]: { csvYear: 1984, mbYear: 1970, year: 1970, status: 'ok' } };
      const { cards } = buildDeck(editions, ['aaae0002'], noShuffle, years);
      // aaae0002 lists it as 1984 (Spotify), aaae0001 prints 1985
      expect(cards.find((c) => c.trackId === moon)?.year).toBe(1985);
    });
  });

  it('shuffle does not change its input', () => {
    const input = [1, 2, 3, 4];
    expect(shuffle(input, () => 0)).toHaveLength(4);
    expect(input).toEqual([1, 2, 3, 4]);
  });
});
