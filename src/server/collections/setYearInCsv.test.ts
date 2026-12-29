import { parseCollectionRows } from './parseCsv';
import { setYearsInCsv } from './setYearInCsv';
import type { SongYear } from './songYear';

const link = (id: string): string => `https://open.spotify.com/track/${id}`;
const songYear = (
  year: number,
  yearStatus?: SongYear['yearStatus'],
  proposedMusicBrainz?: SongYear['proposedMusicBrainz'],
  proposedAi?: SongYear['proposedAi'],
): SongYear => ({
  year,
  yearStatus,
  proposedMusicBrainz,
  proposedAi,
});
const confirmed = (year: number): SongYear => songYear(year, 'confirmed');
const notChecked = (year: number): SongYear => songYear(year);

const setYearInCsv = (text: string, songId: string, year: SongYear) => {
  const next = setYearsInCsv(text, new Map([[songId, year]]));
  const oldYears = next.oldYears.get(songId);

  return oldYears ? { text: next.text, oldYears } : null;
};

describe('setYearsInCsv', () => {
  it('writes several songs at once, each with its own cells, and adds each missing column once', () => {
    const csv = `year,spotify\n1980,${link('T1')}\n1990,${link('T2')}\n1985,${link('T1')}\n2000,${link('T3')}\n`;
    const songYears = new Map([
      ['T1', songYear(1970, 'to-confirm', undefined, 'unknown')],
      ['T2', songYear(1990, 'to-confirm', 1975)],
      ['T9', confirmed(1960)],
    ]);

    expect(setYearsInCsv(csv, songYears)).toEqual({
      text: `year,spotify,status,proposed_musicbrainz,proposed_ai\n1970,${link('T1')},to-confirm,,unknown\n1990,${link('T2')},to-confirm,1975\n1970,${link('T1')},to-confirm,,unknown\n2000,${link('T3')}\n`,
      oldYears: new Map([
        ['T1', ['1980', '1985']],
        ['T2', []],
      ]),
    });
  });

  it('changes only the year cell of the row and adds the status column', () => {
    const csv = `card,artist,title,year,spotify\n1,A,"One, two",1980,${link('T1')}\n2,B,Two,1990,${link('T2')}\n`;

    expect(setYearInCsv(csv, 'T2', confirmed(1991))?.text).toBe(
      `card,artist,title,year,spotify,status\n1,A,"One, two",1980,${link('T1')}\n2,B,Two,1991,${link('T2')},confirmed\n`,
    );
  });

  it('keeps CRLF line ends, quotes, a BOM and a file without the last newline', () => {
    const bom = '\xEF\xBB\xBF';
    const csv = `${bom}Artist,Title,Year,Spotify,status\r\n"Q ""x""",T,"1980","${link('T1')}",\r\nB,U,1990,${link('T2')},`;

    expect(setYearInCsv(csv, 'T1', confirmed(1981))?.text).toBe(
      `${bom}Artist,Title,Year,Spotify,status\r\n"Q ""x""",T,1981,"${link('T1')}",confirmed\r\nB,U,1990,${link('T2')},`,
    );
  });

  it('fills a short row up to the status column, and adds a year column when there is none', () => {
    const csv = `spotify,note\n${link('T1')}\n`;

    expect(setYearInCsv(csv, 'T1', confirmed(1975))?.text).toBe(
      `spotify,note,year,status\n${link('T1')},,1975,confirmed\n`,
    );
  });

  it('writes every row of a repeated song, and keeps a quoted line break in another row', () => {
    const csv = `title,year,spotify\n"Line\none",1980,${link('T1')}\nAgain,1980,${link('T1')}?si=x\n`;

    expect(setYearInCsv(csv, 'T1', confirmed(1979))?.text).toBe(
      `title,year,spotify,status\n"Line\none",1979,${link('T1')},confirmed\nAgain,1979,${link('T1')}?si=x,confirmed\n`,
    );
  });

  it('writes the year into an empty last year cell, before a new status column', () => {
    expect(setYearInCsv(`title,artist,spotify,year\nT,A,${link('T1')},\n`, 'T1', confirmed(1999))?.text).toBe(
      `title,artist,spotify,year,status\nT,A,${link('T1')},1999,confirmed\n`,
    );
    expect(setYearInCsv(`title,artist,spotify,year\r\nT,A,${link('T1')},\r\n`, 'T1', confirmed(1999))?.text).toBe(
      `title,artist,spotify,year,status\r\nT,A,${link('T1')},1999,confirmed\r\n`,
    );
    expect(setYearInCsv(`title,artist,spotify,year\nT,A,${link('T1')},`, 'T1', confirmed(1999))?.text).toBe(
      `title,artist,spotify,year,status\nT,A,${link('T1')},1999,confirmed`,
    );
  });

  it('writes the year into an empty last year cell when the status column is there', () => {
    expect(setYearInCsv(`spotify,year,status\n${link('T1')},\n`, 'T1', confirmed(1999))?.text).toBe(
      `spotify,year,status\n${link('T1')},1999,confirmed\n`,
    );
    expect(setYearInCsv(`spotify,year,status\r\n${link('T1')},,\r\n`, 'T1', confirmed(1999))?.text).toBe(
      `spotify,year,status\r\n${link('T1')},1999,confirmed\r\n`,
    );
  });

  it('writes the year into a short row that ends in an empty year cell', () => {
    expect(setYearInCsv(`spotify,year,note,status\n${link('T1')},\n`, 'T1', confirmed(1999))?.text).toBe(
      `spotify,year,note,status\n${link('T1')},1999,,confirmed\n`,
    );
    expect(setYearInCsv(`spotify,year,note\r\n${link('T1')},\r\n`, 'T1', confirmed(1999))?.text).toBe(
      `spotify,year,note,status\r\n${link('T1')},1999,,confirmed\r\n`,
    );
  });

  it('finds the status column wherever it is, replaces an unknown status and leaves the old year_checked column', () => {
    expect(
      setYearInCsv(`Status,spotify,year_checked,year\nmaybe,${link('T1')},yes,1980\n`, 'T1', confirmed(1980))?.text,
    ).toBe(`Status,spotify,year_checked,year\nconfirmed,${link('T1')},yes,1980\n`);
  });

  it.each([
    ['of the song', `A,One,1980,${link('T1')},my note\nB,Two,1990,${link('T2')}\n`, 'Line 2'],
    ['of another song', `A,"One\n1",1980,${link('T1')}\nB,Two,1990,${link('T2')},,my note\n`, 'Line 4'],
  ])('refuses to add a column when a row %s has text after the last column', (_, rows, line) => {
    expect(() => setYearInCsv(`artist,title,year,spotify\n${rows}`, 'T1', confirmed(1975))).toThrow(line);
  });

  it('takes an empty cell after the last column as the empty cell of the new column', () => {
    const csv = `artist,title,year,spotify\nA,One,1980,${link('T1')},,\nB,Two,1990,${link('T2')},""\n`;

    expect(setYearInCsv(csv, 'T1', confirmed(1975))?.text).toBe(
      `artist,title,year,spotify,status\nA,One,1975,${link('T1')},confirmed,\nB,Two,1990,${link('T2')},""\n`,
    );
  });

  it('keeps the text after the last column when the file has both columns', () => {
    expect(setYearInCsv(`year,status,spotify\n1980,,${link('T1')},my note\n`, 'T1', confirmed(1975))?.text).toBe(
      `year,status,spotify\n1975,confirmed,${link('T1')},my note\n`,
    );
  });

  it('finds a quoted first column after a BOM', () => {
    const bom = '\xEF\xBB\xBF';

    expect(setYearInCsv(`${bom}"spotify","year"\n${link('T1')},1980\n`, 'T1', confirmed(1975))?.text).toBe(
      `${bom}"spotify","year",status\n${link('T1')},1975,confirmed\n`,
    );
    expect(setYearInCsv(`${bom}"year","spotify"\n1980,${link('T1')}\n`, 'T1', confirmed(1975))?.text).toBe(
      `${bom}"year","spotify",status\n1975,${link('T1')},confirmed\n`,
    );
    expect(setYearInCsv(`${bom}"status","year","spotify"\n,1980,${link('T1')}\n`, 'T1', confirmed(1975))?.text).toBe(
      `${bom}"status","year","spotify"\nconfirmed,1975,${link('T1')}\n`,
    );
  });

  it('uses the last of two columns with the same name, as the reader does', () => {
    const header = 'spotify,year,status,spotify,year,status';
    const csv = `${header}\n${link('T2')},1980,,${link('T1')},1981,\n`;

    expect(setYearInCsv(csv, 'T1', confirmed(1975))).toEqual({
      text: `${header}\n${link('T2')},1980,,${link('T1')},1975,confirmed\n`,
      oldYears: ['1981'],
    });
    expect(setYearInCsv(csv, 'T2', confirmed(1975))).toBeNull();
  });

  it('reads the first of two columns when a short row does not reach the last one, as the reader does', () => {
    expect(setYearInCsv(`year,spotify,year,spotify\n1980,${link('T1')}\n`, 'T1', confirmed(1975))).toEqual({
      text: `year,spotify,year,spotify,status\n1980,${link('T1')},1975,,confirmed\n`,
      oldYears: ['1980'],
    });
  });

  it('gives null when the file has no row of the song', () => {
    expect(setYearInCsv(`year,spotify\n1980,${link('T1')}\n`, 'T9', confirmed(1980))).toBeNull();
  });

  it('writes a file that the reader takes back with the new year and `confirmed`', () => {
    const csv = `artist,title,year,spotify\nA,One,1980,${link('T1')}\nB,Two,1990,${link('T2')}\n`;
    const { rows } = parseCollectionRows(setYearInCsv(csv, 'T1', confirmed(1977))?.text ?? '');

    expect(rows).toEqual([
      {
        songId: 'T1',
        sources: { spotifyId: 'T1' },
        title: 'One',
        artist: 'A',
        year: 1977,
        yearStatus: 'confirmed',
      },
      {
        songId: 'T2',
        sources: { spotifyId: 'T2' },
        title: 'Two',
        artist: 'B',
        year: 1990,
        yearStatus: undefined,
      },
    ]);
  });

  it('writes the status `auto-confirmed`', () => {
    expect(setYearInCsv(`year,spotify\n1980,${link('T1')}\n`, 'T1', songYear(1980, 'auto-confirmed'))).toEqual({
      text: `year,spotify,status\n1980,${link('T1')},auto-confirmed\n`,
      oldYears: [],
    });
  });

  it('adds no status column for a year that is not checked, so text after the last column is no problem', () => {
    expect(setYearInCsv(`year,spotify\n1980,${link('T1')},my note\n`, 'T1', notChecked(1975))).toEqual({
      text: `year,spotify\n1975,${link('T1')},my note\n`,
      oldYears: ['1980'],
    });
  });

  it('for a year that is not checked, removes a year status and keeps an unknown word', () => {
    expect(
      setYearInCsv(`year,spotify,status\n,${link('T1')},confirmed\n1980,${link('T1')},maybe\n`, 'T1', notChecked(1975))
        ?.text,
    ).toBe(`year,spotify,status\n1975,${link('T1')},\n1975,${link('T1')},maybe\n`);
  });

  it('writes the Proposed year of MusicBrainz and adds its column at the end of the header', () => {
    expect(
      setYearInCsv(`year,spotify\n1980,${link('T1')}\n1990,${link('T2')}\n`, 'T1', songYear(1980, 'to-confirm', 1975)),
    ).toEqual({
      text: `year,spotify,status,proposed_musicbrainz\n1980,${link('T1')},to-confirm,1975\n1990,${link('T2')}\n`,
      oldYears: [],
    });
  });

  it('adds no Proposed year column when there is no Proposed year', () => {
    expect(setYearInCsv(`year,spotify\n1980,${link('T1')}\n`, 'T1', songYear(1980, 'to-confirm'))?.text).toBe(
      `year,spotify,status\n1980,${link('T1')},to-confirm\n`,
    );
  });

  it('removes an old Proposed year when there is none now, and keeps a text there that is not a year', () => {
    const csv = `year,proposed_musicbrainz,spotify,status\n1980,1975,${link('T1')},\n1980,maybe,${link('T1')},\n`;

    expect(setYearInCsv(csv, 'T1', songYear(1980, 'auto-confirmed'))?.text).toBe(
      `year,proposed_musicbrainz,spotify,status\n1980,,${link('T1')},auto-confirmed\n1980,maybe,${link('T1')},auto-confirmed\n`,
    );
  });

  it.each<[string, SongYear]>([
    ['a year', songYear(1980, 'to-confirm', 1975)],
    ['no match', songYear(1980, 'to-confirm')],
    ['nothing for a year that is confirmed', songYear(1980, 'auto-confirmed')],
  ])('replaces an old `pending` of MusicBrainz with %s', (_, year) => {
    const csv = `year,proposed_musicbrainz,spotify,status\n1980,pending,${link('T1')},to-confirm\n`;

    expect(setYearInCsv(csv, 'T1', year)?.text).toBe(
      `year,proposed_musicbrainz,spotify,status\n1980,${year.proposedMusicBrainz ?? ''},${link('T1')},${year.yearStatus}\n`,
    );
  });

  it('writes `pending`, and the reader takes it back', () => {
    const aiOnly = songYear(1980, 'to-confirm', 'pending', 1975);
    const { text } = setYearInCsv(`year,spotify\n1980,${link('T1')}\n`, 'T1', aiOnly)!;

    expect(text).toBe(
      `year,spotify,status,proposed_musicbrainz,proposed_ai\n1980,${link('T1')},to-confirm,pending,1975\n`,
    );
    expect(parseCollectionRows(text).rows).toMatchObject([aiOnly]);
  });

  it.each([
    ['a year', 1975],
    ['`unknown`', 'unknown'],
  ] as const)('writes the AI answer and adds its column at the end of the header: %s', (_, proposedAi) => {
    expect(
      setYearInCsv(
        `year,spotify,status\n1980,${link('T1')},\n1990,${link('T2')},\n`,
        'T1',
        songYear(1980, 'to-confirm', undefined, proposedAi),
      )?.text,
    ).toBe(`year,spotify,status,proposed_ai\n1980,${link('T1')},to-confirm,${proposedAi}\n1990,${link('T2')},\n`);
  });

  it('removes an old AI answer when AI was not asked now, and keeps a text there that is not an answer', () => {
    const rows = (...cells: string[]): string =>
      `proposed_ai,year,spotify,status\n${cells.map((cell) => `${cell},1980,${link('T1')},to-confirm\n`).join('')}`;

    expect(setYearInCsv(rows('1975', 'unknown', 'maybe'), 'T1', songYear(1980, 'to-confirm'))?.text).toBe(
      rows('', '', 'maybe'),
    );
  });

  it('refuses to add the AI column when a row has text after the last column', () => {
    const csv = `year,spotify,status\n1980,${link('T1')},\n1990,${link('T2')},,my note\n`;

    expect(() => setYearInCsv(csv, 'T1', songYear(1980, 'to-confirm', undefined, 'unknown'))).toThrow('Line 3');
  });

  it('refuses to add the Proposed year column when a row has text after the last column', () => {
    const csv = `year,spotify,status\n1980,${link('T1')},\n1990,${link('T2')},,my note\n`;

    expect(() => setYearInCsv(csv, 'T1', songYear(1980, 'to-confirm', 1975))).toThrow('Line 3');
  });
});
