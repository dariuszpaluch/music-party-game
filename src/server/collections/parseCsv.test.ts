import { readFileSync } from 'fs';
import path from 'path';

import { parseCollectionRows } from './parseCsv';

const FIXTURES = path.join(__dirname, 'fixtures');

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
});
