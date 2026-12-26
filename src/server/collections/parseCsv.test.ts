import { readFileSync } from 'fs';
import path from 'path';

import { parseCollectionRows } from './parseCsv';

const FIXTURES = path.join(__dirname, 'fixtures');

describe('parseCollectionRows', () => {
  it('reads quoted commas and doubled quotes, strips the query of a link, counts bad rows', () => {
    const { rows, skipped } = parseCollectionRows(readFileSync(path.join(FIXTURES, 'fx-oldies.csv'), 'utf8'));
    expect(rows.map((row) => [row.songId, row.title, row.year])).toEqual([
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
        songId: 'T1',
        sources: { spotifyId: 'T1' },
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
          songId: 'T1',
          sources: { spotifyId: 'T1' },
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
        songId: 'T1',
        sources: { spotifyId: 'T1' },
        title: 'Title',
        artist: '',
        year: 2000,
        yearStatus: undefined,
      },
      {
        songId: 'T2',
        sources: { spotifyId: 'T2' },
        title: '',
        artist: 'Artist',
        year: undefined,
        yearStatus: undefined,
      },
    ]);
  });

  it('skips and counts a row without a Spotify link', () => {
    const csv = `${HEAD}A,B,2000,\nA,B,2000,${link('T2')}\n`;
    expect(parseCollectionRows(csv)).toMatchObject({ rows: [{ songId: 'T2' }], skipped: 1 });
  });
});

describe('parseCollectionRows with Song files', () => {
  const link = 'https://open.spotify.com/track/T1';
  const csv = `artist,title,year,spotify,File
Band,Both,1999,${link},rock/both.mp3
Band,Only file,1980,,rock\\only.mp3
Band,No source,1970,,
`;

  it('needs one source: a link, a file or both. A row without a source is skipped', () => {
    const { rows, skipped } = parseCollectionRows(csv, { hasSongFiles: true });
    expect(rows.map(({ title, songId, sources }) => ({ title, songId, sources }))).toEqual([
      { title: 'Both', songId: 'T1', sources: { spotifyId: 'T1', file: 'rock/both.mp3' } },
      {
        title: 'Only file',
        songId: expect.stringMatching(/^file[0-9a-f]{32}$/),
        sources: { file: 'rock/only.mp3' },
      },
    ]);
    expect(skipped).toBe(1);
  });

  it('ignores the column when the app has no folder with Song files', () => {
    const { rows, skipped } = parseCollectionRows(csv);
    expect(rows.map(({ title, sources }) => ({ title, sources }))).toEqual([
      { title: 'Both', sources: { spotifyId: 'T1' } },
    ]);
    expect(skipped).toBe(2);
  });

  it('gives the same rows as before for a CSV without the column', () => {
    const old = readFileSync(path.join(FIXTURES, 'fx-oldies.csv'), 'utf8');
    expect(parseCollectionRows(old, { hasSongFiles: true })).toEqual(parseCollectionRows(old));
  });

  it('takes a file of a row whose link is not a song link', () => {
    const { rows } = parseCollectionRows('spotify,file\nhttps://example.com/x,a.mp3\n', { hasSongFiles: true });
    expect(rows.map(({ sources }) => sources)).toEqual([{ file: 'a.mp3' }]);
  });
});
