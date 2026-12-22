import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import fsPromises from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';

import { setYearInCsv, writeConfirmedYear } from './confirmedYear';
import { parseCollectionCsv } from './parseCsv';

const link = (id: string): string => `https://open.spotify.com/track/${id}`;

describe('setYearInCsv', () => {
  it('changes only the year cell of the row and adds the status column', () => {
    const csv = `card,artist,title,year,spotify\n1,A,"One, two",1980,${link('T1')}\n2,B,Two,1990,${link('T2')}\n`;

    expect(setYearInCsv(csv, 'T2', 1991)).toBe(
      `card,artist,title,year,spotify,status\n1,A,"One, two",1980,${link('T1')}\n2,B,Two,1991,${link('T2')},confirmed\n`,
    );
  });

  it('keeps CRLF line ends, quotes, a BOM and a file without the last newline', () => {
    const bom = '\xEF\xBB\xBF';
    const csv = `${bom}Artist,Title,Year,Spotify,status\r\n"Q ""x""",T,"1980","${link('T1')}",\r\nB,U,1990,${link('T2')},`;

    expect(setYearInCsv(csv, 'T1', 1981)).toBe(
      `${bom}Artist,Title,Year,Spotify,status\r\n"Q ""x""",T,1981,"${link('T1')}",confirmed\r\nB,U,1990,${link('T2')},`,
    );
  });

  it('fills a short row up to the status column, and adds a year column when there is none', () => {
    const csv = `spotify,note\n${link('T1')}\n`;

    expect(setYearInCsv(csv, 'T1', 1975)).toBe(`spotify,note,year,status\n${link('T1')},,1975,confirmed\n`);
  });

  it('writes every row of a repeated song, and keeps a quoted line break in another row', () => {
    const csv = `title,year,spotify\n"Line\none",1980,${link('T1')}\nAgain,1980,${link('T1')}?si=x\n`;

    expect(setYearInCsv(csv, 'T1', 1979)).toBe(
      `title,year,spotify,status\n"Line\none",1979,${link('T1')},confirmed\nAgain,1979,${link('T1')}?si=x,confirmed\n`,
    );
  });

  it('writes the year into an empty last year cell, before a new status column', () => {
    expect(setYearInCsv(`title,artist,spotify,year\nT,A,${link('T1')},\n`, 'T1', 1999)).toBe(
      `title,artist,spotify,year,status\nT,A,${link('T1')},1999,confirmed\n`,
    );
    expect(setYearInCsv(`title,artist,spotify,year\r\nT,A,${link('T1')},\r\n`, 'T1', 1999)).toBe(
      `title,artist,spotify,year,status\r\nT,A,${link('T1')},1999,confirmed\r\n`,
    );
    expect(setYearInCsv(`title,artist,spotify,year\nT,A,${link('T1')},`, 'T1', 1999)).toBe(
      `title,artist,spotify,year,status\nT,A,${link('T1')},1999,confirmed`,
    );
  });

  it('writes the year into an empty last year cell when the status column is there', () => {
    expect(setYearInCsv(`spotify,year,status\n${link('T1')},\n`, 'T1', 1999)).toBe(
      `spotify,year,status\n${link('T1')},1999,confirmed\n`,
    );
    expect(setYearInCsv(`spotify,year,status\r\n${link('T1')},,\r\n`, 'T1', 1999)).toBe(
      `spotify,year,status\r\n${link('T1')},1999,confirmed\r\n`,
    );
  });

  it('writes the year into a short row that ends in an empty year cell', () => {
    expect(setYearInCsv(`spotify,year,note,status\n${link('T1')},\n`, 'T1', 1999)).toBe(
      `spotify,year,note,status\n${link('T1')},1999,,confirmed\n`,
    );
    expect(setYearInCsv(`spotify,year,note\r\n${link('T1')},\r\n`, 'T1', 1999)).toBe(
      `spotify,year,note,status\r\n${link('T1')},1999,,confirmed\r\n`,
    );
  });

  it('finds the status column wherever it is, replaces an unknown status and leaves the old year_checked column', () => {
    expect(setYearInCsv(`Status,spotify,year_checked,year\nmaybe,${link('T1')},yes,1980\n`, 'T1', 1980)).toBe(
      `Status,spotify,year_checked,year\nconfirmed,${link('T1')},yes,1980\n`,
    );
  });

  it('gives null when the file has no row of the song', () => {
    expect(setYearInCsv(`year,spotify\n1980,${link('T1')}\n`, 'T9', 1980)).toBeNull();
  });

  it('writes a file that the reader takes back with the new year and `confirmed`', () => {
    const csv = `artist,title,year,spotify\nA,One,1980,${link('T1')}\nB,Two,1990,${link('T2')}\n`;
    const { rows } = parseCollectionCsv(setYearInCsv(csv, 'T1', 1977) ?? '');

    expect(rows).toEqual([
      {
        spotifyId: 'T1',
        title: 'One',
        artist: 'A',
        year: 1977,
        yearStatus: 'confirmed',
      },
      {
        spotifyId: 'T2',
        title: 'Two',
        artist: 'B',
        year: 1990,
        yearStatus: undefined,
      },
    ]);
  });
});

describe('writeConfirmedYear', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'collection-year-'));
  });

  afterEach(() => {
    chmodSync(dir, 0o755);
    rmSync(dir, { recursive: true, force: true });
  });

  it('writes every collection file that holds the song, and leaves no temp file', async () => {
    const polish = `artist,title,year,spotify\nKombi,Ż,1984,${link('T1')}\n`;
    writeFileSync(path.join(dir, 'a.csv'), polish);
    writeFileSync(path.join(dir, 'b.csv'), `year,year_source,spotify\n1985,card,${link('T1')}\n`);
    writeFileSync(path.join(dir, 'c.csv'), `year,spotify\n2000,${link('T2')}\n`);

    expect(await writeConfirmedYear(dir, 'T1', 1983)).toBe(2);
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(
      `artist,title,year,spotify,status\nKombi,Ż,1983,${link('T1')},confirmed\n`,
    );
    expect(readFileSync(path.join(dir, 'b.csv'), 'utf8')).toBe(
      `year,year_source,spotify,status\n1983,card,${link('T1')},confirmed\n`,
    );
    expect(readFileSync(path.join(dir, 'c.csv'), 'utf8')).toBe(`year,spotify\n2000,${link('T2')}\n`);
    expect(readdirSync(dir).sort()).toEqual(['a.csv', 'b.csv', 'c.csv']);
  });

  it('keeps both years when two writes to one file run at the same time', async () => {
    writeFileSync(path.join(dir, 'a.csv'), `year,spotify\n1980,${link('T1')}\n1990,${link('T2')}\n`);

    expect(await Promise.all([writeConfirmedYear(dir, 'T1', 1981), writeConfirmedYear(dir, 'T2', 1991)])).toEqual([
      1, 1,
    ]);
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(
      `year,spotify,status\n1981,${link('T1')},confirmed\n1991,${link('T2')},confirmed\n`,
    );
  });

  it('does not write a file that already has the year and `confirmed`, so a read-only folder is no error', async () => {
    writeFileSync(path.join(dir, 'a.csv'), `status,year,spotify\nconfirmed,1981,${link('T1')}\n`);
    chmodSync(dir, 0o555);

    expect(await writeConfirmedYear(dir, 'T1', 1981)).toBe(1);
  });

  it('throws and keeps the file as it was when the folder is read only', async () => {
    const csv = `year,spotify\n1980,${link('T1')}\n`;
    writeFileSync(path.join(dir, 'a.csv'), csv);
    chmodSync(dir, 0o555);

    await expect(writeConfirmedYear(dir, 'T1', 1981)).rejects.toMatchObject({
      code: expect.stringMatching(/EACCES|EROFS|EPERM/),
    });
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(csv);
  });

  it('writes no file when one file of the song cannot be read', async () => {
    const csv = `year,spotify\n1980,${link('T1')}\n`;
    writeFileSync(path.join(dir, 'a.csv'), csv);
    writeFileSync(path.join(dir, 'b.csv'), csv);
    chmodSync(path.join(dir, 'b.csv'), 0o000);

    await expect(writeConfirmedYear(dir, 'T1', 1981)).rejects.toMatchObject({ code: 'EACCES' });
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(csv);
    expect(readdirSync(dir).sort()).toEqual(['a.csv', 'b.csv']);
  });

  it('writes no file and leaves no temp file when the write of the second file fails', async () => {
    const csv = `year,spotify\n1980,${link('T1')}\n`;
    writeFileSync(path.join(dir, 'a.csv'), csv);
    writeFileSync(path.join(dir, 'b.csv'), csv);
    const readOnly = Object.assign(new Error('read-only file system'), { code: 'EROFS' });
    const writeFile = fsPromises.writeFile;
    jest.spyOn(fsPromises, 'writeFile').mockImplementationOnce(writeFile).mockRejectedValueOnce(readOnly);

    await expect(writeConfirmedYear(dir, 'T1', 1981)).rejects.toBe(readOnly);
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(csv);
    expect(readdirSync(dir).sort()).toEqual(['a.csv', 'b.csv']);
  });
});
