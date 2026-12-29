import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'fs';
import fsPromises from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';

import { copySongYears, writeCheckedYear, writeConfirmedYear, type CheckedYear } from './confirmedYear';
import { songIdOf } from './songId';

const link = (id: string): string => `https://open.spotify.com/track/${id}`;

describe('writeConfirmedYear', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'collection-year-'));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    chmodSync(dir, 0o755);
    rmSync(dir, { recursive: true, force: true });
  });

  it('writes every collection file that holds the song, and leaves no temp file', async () => {
    const polish = `artist,title,year,spotify\nKombi,Ż,1984,${link('T1')}\n`;
    writeFileSync(path.join(dir, 'a.csv'), polish);
    writeFileSync(path.join(dir, 'b.csv'), `year,year_source,spotify\n1985,card,${link('T1')}\n`);
    writeFileSync(path.join(dir, 'c.csv'), `year,spotify\n2000,${link('T2')}\n`);

    expect(await writeConfirmedYear({ dir, songId: 'T1', year: 1983 })).toBe(2);
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(
      `artist,title,year,spotify,status\nKombi,Ż,1983,${link('T1')},confirmed\n`,
    );
    expect(readFileSync(path.join(dir, 'b.csv'), 'utf8')).toBe(
      `year,year_source,spotify,status\n1983,card,${link('T1')},confirmed\n`,
    );
    expect(readFileSync(path.join(dir, 'c.csv'), 'utf8')).toBe(`year,spotify\n2000,${link('T2')}\n`);
    expect(readdirSync(dir).sort()).toEqual(['a.csv', 'b.csv', 'c.csv', 'year-changes.log']);
  });

  it('keeps both years when two writes to one file run at the same time', async () => {
    writeFileSync(path.join(dir, 'a.csv'), `year,spotify\n1980,${link('T1')}\n1990,${link('T2')}\n`);

    expect(
      await Promise.all([
        writeConfirmedYear({ dir, songId: 'T1', year: 1981 }),
        writeConfirmedYear({ dir, songId: 'T2', year: 1991 }),
      ]),
    ).toEqual([1, 1]);
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(
      `year,spotify,status\n1981,${link('T1')},confirmed\n1991,${link('T2')},confirmed\n`,
    );
  });

  it('does not write a file that already has the year and `confirmed`, so a read-only folder is no error', async () => {
    writeFileSync(path.join(dir, 'a.csv'), `status,year,spotify\nconfirmed,1981,${link('T1')}\n`);
    chmodSync(dir, 0o555);

    expect(await writeConfirmedYear({ dir, songId: 'T1', year: 1981 })).toBe(1);
  });

  it('throws and keeps the file as it was when the folder is read only', async () => {
    const csv = `year,spotify\n1980,${link('T1')}\n`;
    writeFileSync(path.join(dir, 'a.csv'), csv);
    chmodSync(dir, 0o555);

    await expect(writeConfirmedYear({ dir, songId: 'T1', year: 1981 })).rejects.toMatchObject({
      code: expect.stringMatching(/EACCES|EROFS|EPERM/),
    });
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(csv);
  });

  it('writes no file when one file of the song cannot be read', async () => {
    const csv = `year,spotify\n1980,${link('T1')}\n`;
    writeFileSync(path.join(dir, 'a.csv'), csv);
    writeFileSync(path.join(dir, 'b.csv'), csv);
    chmodSync(path.join(dir, 'b.csv'), 0o000);

    await expect(writeConfirmedYear({ dir, songId: 'T1', year: 1981 })).rejects.toMatchObject({
      code: 'EACCES',
    });
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(csv);
    expect(readdirSync(dir).sort()).toEqual(['a.csv', 'b.csv']);
  });

  it('writes no file when one file has text after its last column, and names that file and the line', async () => {
    const csv = `year,spotify\n1980,${link('T1')}\n`;
    const withNote = `year,spotify\n1980,${link('T1')}\n1990,${link('T2')},my note\n`;
    writeFileSync(path.join(dir, 'a.csv'), csv);
    writeFileSync(path.join(dir, 'b.csv'), withNote);

    await expect(writeConfirmedYear({ dir, songId: 'T1', year: 1975 })).rejects.toThrow(/b\.csv.*Line 3/);
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(csv);
    expect(readFileSync(path.join(dir, 'b.csv'), 'utf8')).toBe(withNote);
    expect(readdirSync(dir).sort()).toEqual(['a.csv', 'b.csv']);
  });

  it.each([
    ['an empty line', '\n'],
    ['a line of spaces', '  \n'],
    ['a BOM and an empty line', '\uFEFF\n'],
  ])('writes a file that has %s before the header', async (_, start) => {
    writeFileSync(path.join(dir, 'a.csv'), `${start}year,spotify\n1980,${link('T1')}\n`);

    expect(await writeConfirmedYear({ dir, songId: 'T1', year: 1975 })).toBe(1);
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(
      `${start}year,spotify,status\n1975,${link('T1')},confirmed\n`,
    );
  });

  it('writes no file when the reader finds the song in a file and the writer does not', async () => {
    const csv = `year,spotify\n1980,${link('T1')}\n`;
    const strayLineBreak = `artist,title,year,spotify\nA,One\rTwo,1980,${link('T1')}\n`;
    writeFileSync(path.join(dir, 'a.csv'), csv);
    writeFileSync(path.join(dir, 'b.csv'), strayLineBreak);

    await expect(writeConfirmedYear({ dir, songId: 'T1', year: 1975 })).rejects.toThrow('b.csv');
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(csv);
    expect(readFileSync(path.join(dir, 'b.csv'), 'utf8')).toBe(strayLineBreak);
  });

  it('writes no file when the write would damage another cell', async () => {
    const csv = `spotify,title,year\n${link('T1')},One\rTwo,1980\n`;
    writeFileSync(path.join(dir, 'a.csv'), csv);

    await expect(writeConfirmedYear({ dir, songId: 'T1', year: 1975 })).rejects.toThrow('a.csv');
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(csv);
    expect(readdirSync(dir)).toEqual(['a.csv']);
  });

  it('writes no file and leaves no temp file when the write of the second file fails', async () => {
    const csv = `year,spotify\n1980,${link('T1')}\n`;
    writeFileSync(path.join(dir, 'a.csv'), csv);
    writeFileSync(path.join(dir, 'b.csv'), csv);
    const readOnly = Object.assign(new Error('read-only file system'), {
      code: 'EROFS',
    });
    const writeFile = fsPromises.writeFile;
    jest.spyOn(fsPromises, 'writeFile').mockImplementationOnce(writeFile).mockRejectedValueOnce(readOnly);

    await expect(writeConfirmedYear({ dir, songId: 'T1', year: 1981 })).rejects.toBe(readOnly);
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(csv);
    expect(readdirSync(dir).sort()).toEqual(['a.csv', 'b.csv']);
  });

  it('changes nothing when the save fails between two files, and the next save writes both', async () => {
    const csv = `year,spotify,status\n1975,${link('T1')},confirmed\n`;
    writeFileSync(path.join(dir, 'a.csv'), csv);
    writeFileSync(path.join(dir, 'b.csv'), csv);
    const busy = Object.assign(new Error('busy'), { code: 'EBUSY' });
    const { rename } = fsPromises;
    jest.spyOn(fsPromises, 'rename').mockImplementationOnce(rename).mockRejectedValueOnce(busy);

    await expect(writeConfirmedYear({ dir, songId: 'T1', year: 1980 })).rejects.toBe(busy);
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(csv);
    expect(readFileSync(path.join(dir, 'b.csv'), 'utf8')).toBe(csv);
    expect(readdirSync(dir).sort()).toEqual(['a.csv', 'b.csv']);

    await writeConfirmedYear({ dir, songId: 'T1', year: 1980 });
    await copySongYears(dir);
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(csv.replace('1975', '1980'));
    expect(readFileSync(path.join(dir, 'b.csv'), 'utf8')).toBe(csv.replace('1975', '1980'));
  });

  it('writes the file that a link points to, and keeps the link', async () => {
    const target = mkdtempSync(path.join(tmpdir(), 'linked-'));
    writeFileSync(path.join(target, 'real.csv'), `year,spotify\n1980,${link('T1')}\n`);
    symlinkSync(path.join(target, 'real.csv'), path.join(dir, 'a.csv'));

    await writeConfirmedYear({ dir, songId: 'T1', year: 1975 });
    expect(lstatSync(path.join(dir, 'a.csv')).isSymbolicLink()).toBe(true);
    expect(readFileSync(path.join(target, 'real.csv'), 'utf8')).toContain(`1975,${link('T1')},confirmed`);
    expect(readdirSync(target)).toEqual(['real.csv']);
    expect(readFileSync(path.join(dir, 'year-changes.log'), 'utf8')).toContain('\ta.csv\t1980\t1975\t');
    rmSync(target, { recursive: true });
  });

  it('keeps the Proposed year of the Year check, in every row of the song', async () => {
    const head = 'year,spotify,status,proposed_musicbrainz\n';
    writeFileSync(path.join(dir, 'a.csv'), `${head}1980,${link('T1')},to-confirm,1975\n`);
    writeFileSync(path.join(dir, 'b.csv'), `year,spotify\n1980,${link('T1')}\n`);

    await writeConfirmedYear({ dir, songId: 'T1', year: 1978 });
    expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toBe(`${head}1978,${link('T1')},confirmed,1975\n`);
    expect(readFileSync(path.join(dir, 'b.csv'), 'utf8')).toBe(`${head}1978,${link('T1')},confirmed,1975\n`);
  });

  it('removes the `pending` of MusicBrainz, and keeps the AI answer, in every row of the song', async () => {
    const head = 'year,spotify,status,proposed_musicbrainz,proposed_ai\n';
    writeFileSync(path.join(dir, 'a.csv'), `${head}1980,${link('T1')},to-confirm,pending,1975\n`);
    writeFileSync(path.join(dir, 'b.csv'), `${head}1980,${link('T1')},,,\n`);

    await writeConfirmedYear({ dir, songId: 'T1', year: 1975 });
    const written = `${head}1975,${link('T1')},confirmed,,1975\n`;
    expect(['a.csv', 'b.csv'].map((name) => readFileSync(path.join(dir, name), 'utf8'))).toEqual([written, written]);
  });

  describe('the change log', () => {
    const TIME = '\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d\\.\\d{3}Z';
    const logText = (): string => readFileSync(path.join(dir, 'year-changes.log'), 'utf8');
    const logLines = (): string[] =>
      logText()
        .replace(new RegExp(`^${TIME}\t`, 'gm'), '')
        .split('\n');

    it('gets one line for each file where the year changed', async () => {
      writeFileSync(path.join(dir, 'a.csv'), `artist,title,year,spotify\nKombi,Żart,1984,${link('T1')}\n`);
      writeFileSync(path.join(dir, 'b.csv'), `spotify\n${link('T1')}\n`);
      writeFileSync(path.join(dir, 'c.csv'), `artist,title,year,spotify\nKombi,Żart,1983,${link('T1')}\n`);
      await writeConfirmedYear({ dir, songId: 'T1', year: 1983 });

      expect(logText()).toMatch(new RegExp(`^${TIME}\thost\ta\\.csv\t1984\t1983\tT1\tKombi\tŻart\n`));
      expect(logLines()).toEqual(['host\ta.csv\t1984\t1983\tT1\tKombi\tŻart', 'host\tb.csv\t\t1983\tT1\t\t', '']);

      await writeConfirmedYear({ dir, songId: 'T1', year: 1990 });
      expect(logLines()).toEqual([
        'host\ta.csv\t1984\t1983\tT1\tKombi\tŻart',
        'host\tb.csv\t\t1983\tT1\t\t',
        'host\ta.csv\t1983\t1990\tT1\tKombi\tŻart',
        'host\tb.csv\t1983\t1990\tT1\t\t',
        'host\tc.csv\t1983\t1990\tT1\tKombi\tŻart',
        '',
      ]);
    });

    it('has no control characters, and a quote before a text that a spreadsheet reads as a formula', async () => {
      writeFileSync(
        path.join(dir, 'a.csv'),
        `artist,title,year,spotify\n=1+1,\x1b[31m\x07@One,1985,${link('T1')}\n-A,\x07+Two,1985,${link('T2')}\n`,
      );
      await writeConfirmedYear({ dir, songId: 'T1', year: 1970 });
      await writeConfirmedYear({ dir, songId: 'T2', year: 1970 });

      expect(logLines()).toEqual([
        "host\ta.csv\t1985\t1970\tT1\t'=1+1\t[31m @One",
        "host\ta.csv\t1985\t1970\tT2\t'-A\t'+Two",
        '',
      ]);
    });

    it('gets no line when the year stays the same', async () => {
      writeFileSync(path.join(dir, 'a.csv'), `year,spotify\n"1984",${link('T1')}\n`);
      await writeConfirmedYear({ dir, songId: 'T1', year: 1984 });

      expect(readdirSync(dir)).toEqual(['a.csv']);
    });

    it('keeps one line for a song with two old years in one file, and for a title with a tab and a line break', async () => {
      writeFileSync(
        path.join(dir, 'a.csv'),
        `artist,title,year,spotify\nA,"One\t\ntwo",1985,${link('T1')}\nA,One,1980,${link('T1')}\n`,
      );
      await writeConfirmedYear({ dir, songId: 'T1', year: 1970 });

      expect(logLines()).toEqual(['host\ta.csv\t1985,1980\t1970\tT1\tA\tOne two', '']);
    });

    it('gets only the line of a file that keeps the new year, when a failed save cannot put its old text back', async () => {
      writeFileSync(path.join(dir, 'a.csv'), `year,spotify\n1980,${link('T1')}\n`);
      writeFileSync(path.join(dir, 'b.csv'), `year,spotify\n1985,${link('T1')}\n`);
      writeFileSync(path.join(dir, 'c.csv'), `year,spotify\n1990,${link('T1')}\n`);
      const serverLog = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const { rename } = fsPromises;
      jest
        .spyOn(fsPromises, 'rename')
        .mockImplementationOnce(rename)
        .mockImplementationOnce(rename)
        .mockRejectedValueOnce(new Error('busy'))
        .mockRejectedValueOnce(new Error('still busy'));

      await expect(writeConfirmedYear({ dir, songId: 'T1', year: 1970 })).rejects.toThrow('1 of 3 files');
      expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toContain('1970');
      expect(readFileSync(path.join(dir, 'b.csv'), 'utf8')).toBe(`year,spotify\n1985,${link('T1')}\n`);
      expect(logLines()).toEqual(['host\ta.csv\t1980\t1970\tT1\t\t', '']);
      expect(serverLog.mock.calls).toEqual([
        [expect.stringContaining('a.csv'), expect.objectContaining({ message: 'still busy' })],
      ]);
      serverLog.mockRestore();

      await writeConfirmedYear({ dir, songId: 'T1', year: 1970 });
      expect(logLines()).toEqual([
        'host\ta.csv\t1980\t1970\tT1\t\t',
        'host\tb.csv\t1985\t1970\tT1\t\t',
        'host\tc.csv\t1990\t1970\tT1\t\t',
        '',
      ]);
      expect(readdirSync(dir).sort()).toEqual(['a.csv', 'b.csv', 'c.csv', 'year-changes.log']);
    });

    it('does not stop the save when the log cannot be written: the server log has the error', async () => {
      writeFileSync(path.join(dir, 'a.csv'), `year,spotify\n1980,${link('T1')}\n`);
      mkdirSync(path.join(dir, 'year-changes.log'));
      const serverLog = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      expect(await writeConfirmedYear({ dir, songId: 'T1', year: 1970 })).toBe(1);
      expect(readFileSync(path.join(dir, 'a.csv'), 'utf8')).toContain(`1970,${link('T1')},confirmed`);
      expect(serverLog).toHaveBeenCalledWith(
        expect.stringContaining('year-changes.log'),
        expect.objectContaining({ code: 'EISDIR' }),
      );
      serverLog.mockRestore();
    });
  });
});

describe('the writes of the Year check', () => {
  let dir: string;

  const HEAD = 'artist,title,year,spotify,status\n';
  const WITH_PROPOSAL = 'artist,title,year,spotify,status,proposed_musicbrainz\n';
  const WITH_AI = 'artist,title,year,spotify,status,proposed_musicbrainz,proposed_ai\n';
  const autoConfirmed = (year: number): CheckedYear => ({
    lookedUpYear: year,
    year,
    yearStatus: 'auto-confirmed',
    proposedMusicBrainz: undefined,
    proposedAi: undefined,
  });
  const toConfirm = (year: number, proposedMusicBrainz?: number): CheckedYear => ({
    ...autoConfirmed(year),
    yearStatus: 'to-confirm',
    proposedMusicBrainz,
  });
  const save = (name: string, text: string): void => writeFileSync(path.join(dir, name), text);
  const read = (name: string): string => readFileSync(path.join(dir, name), 'utf8');
  const logLines = (): string[] =>
    read('year-changes.log')
      .split('\n')
      .map((line) => line.split('\t').slice(1).join('|'));

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'checked-year-'));
  });

  afterEach(() => {
    jest.restoreAllMocks();
    chmodSync(dir, 0o755);
    rmSync(dir, { recursive: true, force: true });
  });

  describe('writeCheckedYear', () => {
    it('writes the year and `auto-confirmed` to every row of the song, and logs the years that changed', async () => {
      save('a.csv', `artist,title,year,spotify\nA,One,1970,${link('T1')}\n`);
      save('b.csv', `artist,title,year,spotify\nA,One,1999,${link('T1')}\nB,Two,1980,${link('T2')}\n`);

      expect(await writeCheckedYear(dir, 'T1', autoConfirmed(1970))).toBe(true);
      expect(read('a.csv')).toBe(`${HEAD}A,One,1970,${link('T1')},auto-confirmed\n`);
      expect(read('b.csv')).toBe(`${HEAD}A,One,1970,${link('T1')},auto-confirmed\nB,Two,1980,${link('T2')}\n`);
      expect(logLines()).toEqual(['year-check|b.csv|1999|1970|T1|A|One', '']);
    });

    it.each([
      ['the host confirmed a year meanwhile', `A,One,1970,${link('T1')},confirmed\n`],
      ['the file has another year meanwhile', `A,One,1971,${link('T1')},\n`],
      [
        'a row with a year that the game cannot read is `confirmed`',
        `A,One,1970,${link('T1')},\nA,One,1985?,${link('T1')},confirmed\n`,
      ],
      ['the song left the files', `B,Two,1980,${link('T2')},\n`],
    ])('writes nothing when %s', async (_, rows) => {
      save('a.csv', HEAD + rows);

      expect(await writeCheckedYear(dir, 'T1', autoConfirmed(1970))).toBe(false);
      expect(read('a.csv')).toBe(HEAD + rows);
      expect(readdirSync(dir)).toEqual(['a.csv']);
    });

    it('writes `to-confirm` and the Proposed year to every row of the song, and keeps the year', async () => {
      save('a.csv', `artist,title,year,spotify\nA,One,1970,${link('T1')}\n`);
      save('b.csv', `${WITH_PROPOSAL}A,One,1970,${link('T1')},to-confirm,1950\nB,Two,1980,${link('T2')},,\n`);

      expect(await writeCheckedYear(dir, 'T1', toConfirm(1970, 1965))).toBe(true);
      expect(read('a.csv')).toBe(`${WITH_PROPOSAL}A,One,1970,${link('T1')},to-confirm,1965\n`);
      expect(read('b.csv')).toBe(
        `${WITH_PROPOSAL}A,One,1970,${link('T1')},to-confirm,1965\nB,Two,1980,${link('T2')},,\n`,
      );
      expect(readdirSync(dir).sort()).toEqual(['a.csv', 'b.csv']);
    });

    it('writes a new year with the AI answer to every row of the song, and logs the old year', async () => {
      save('a.csv', `${WITH_PROPOSAL}A,One,1999,${link('T1')},to-confirm,1970\nB,Two,1980,${link('T2')},,\n`);
      save('b.csv', `${WITH_AI}A,One,1999,${link('T1')},to-confirm,1970,\n`);

      expect(await writeCheckedYear(dir, 'T1', { ...autoConfirmed(1970), lookedUpYear: 1999, proposedAi: 1970 })).toBe(
        true,
      );
      expect(read('a.csv')).toBe(
        `${WITH_AI}A,One,1970,${link('T1')},auto-confirmed,,1970\nB,Two,1980,${link('T2')},,\n`,
      );
      expect(read('b.csv')).toBe(`${WITH_AI}A,One,1970,${link('T1')},auto-confirmed,,1970\n`);
      expect(logLines()).toEqual(['year-check|a.csv|1999|1970|T1|A|One', 'year-check|b.csv|1999|1970|T1|A|One', '']);
    });

    it('writes no new year when the file has another year than the one it looked up', async () => {
      const text = `${HEAD}A,One,1970,${link('T1')},\n`;
      save('a.csv', text);

      expect(await writeCheckedYear(dir, 'T1', { ...autoConfirmed(1970), lookedUpYear: 1999 })).toBe(false);
      expect(read('a.csv')).toBe(text);
    });

    it('never replaces `confirmed` with `to-confirm`', async () => {
      const rows = `A,One,1970,${link('T1')},confirmed\n`;
      save('a.csv', HEAD + rows);

      expect(await writeCheckedYear(dir, 'T1', toConfirm(1970, 1965))).toBe(false);
      expect(read('a.csv')).toBe(HEAD + rows);
    });

    it.each([
      ['an `auto-confirmed` song', 'auto-confirmed,,'],
      ['a year of MusicBrainz', 'to-confirm,1960,unknown'],
      ['no match', 'to-confirm,,unknown'],
    ])('writes no answer that waits for MusicBrainz over %s, but writes the full result', async (_, cells) => {
      save('a.csv', `${WITH_AI}A,One,1970,${link('T1')},${cells}\n`);
      const aiOnly: CheckedYear = { ...toConfirm(1970), proposedMusicBrainz: 'pending', proposedAi: 1965 };

      expect(await writeCheckedYear(dir, 'T1', aiOnly)).toBe(false);
      expect(read('a.csv')).toBe(`${WITH_AI}A,One,1970,${link('T1')},${cells}\n`);
      expect(await writeCheckedYear(dir, 'T1', { ...aiOnly, proposedMusicBrainz: undefined })).toBe(true);
      expect(read('a.csv')).toBe(`${WITH_AI}A,One,1970,${link('T1')},to-confirm,,1965\n`);
    });

    it('changes no file and leaves no temp file when the log cannot be written', async () => {
      const rows = `A,One,1970,${link('T1')},\nA,One,1999,${link('T1')},\n`;
      save('a.csv', HEAD + rows);
      mkdirSync(path.join(dir, 'year-changes.log'));

      await expect(writeCheckedYear(dir, 'T1', autoConfirmed(1970))).rejects.toMatchObject({ code: 'EISDIR' });
      expect(read('a.csv')).toBe(HEAD + rows);
      expect(readdirSync(dir).sort()).toEqual(['a.csv', 'year-changes.log']);
    });
  });

  describe('copySongYears', () => {
    it('copies the year and the status of the strongest row to the rows that differ, with a log line for each file', async () => {
      save(
        'a.csv',
        `${HEAD}A,One,1990,${link('T1')},confirmed\nB,Two,1980,${link('T2')},auto-confirmed\nC,Three,1975,${link('T3')},\n`,
      );
      save('b.csv', `artist,title,year,spotify\nA,One,1984,${link('T1')}\nB,Two,1980,${link('T2')}\n`);
      save('c.csv', `year,spotify\n1977,${link('T3')}\n,${link('T3')}\n`);
      await copySongYears(dir);

      expect(read('b.csv')).toBe(
        `${HEAD}A,One,1990,${link('T1')},confirmed\nB,Two,1980,${link('T2')},auto-confirmed\n`,
      );
      expect(read('c.csv')).toBe(`year,spotify\n1975,${link('T3')}\n1975,${link('T3')}\n`);
      expect(logLines()).toEqual(['year-check|b.csv|1984|1990|T1|A|One', 'year-check|c.csv|1977,|1975|T3||', '']);
    });

    it.each([
      ['a stronger status, also without a Proposed year', '1970,LINK,auto-confirmed,', '1980,LINK,to-confirm,1965'],
      ['the same status and year, and a Proposed year', '1970,LINK,to-confirm,1965', '1970,LINK,to-confirm,'],
      [
        'the same status and year, and an earlier Proposed year',
        '1970,LINK,to-confirm,1960',
        '1970,LINK,to-confirm,1965',
      ],
    ])('copies the Proposed year of the row with %s, whatever file comes first', async (_, strong, weak) => {
      const file = (cells: string): string => `${WITH_PROPOSAL}A,One,${cells.replace('LINK', link('T1'))}\n`;
      save('a.csv', file(weak));
      save('b.csv', file(strong));
      save('c.csv', file(weak));
      await copySongYears(dir);

      expect([read('a.csv'), read('b.csv'), read('c.csv')]).toEqual(Array(3).fill(file(strong)));
    });

    it.each([
      ['an AI answer', '1950', ''],
      ['the answer `unknown`', 'unknown', ''],
      ['a year from AI, not `unknown`', '1950', 'unknown'],
      ['the earliest year from AI', '1950', '1955'],
    ])(
      'of two rows that agree on the rest, copies the one with %s, whatever file comes first',
      async (_, strong, weak) => {
        const file = (answer: string): string => `${WITH_AI}A,One,1970,${link('T1')},to-confirm,1960,${answer}\n`;
        save('a.csv', file(weak));
        save('b.csv', file(strong));
        save('c.csv', file(weak));
        await copySongYears(dir);

        expect([read('a.csv'), read('b.csv'), read('c.csv')]).toEqual(Array(3).fill(file(strong)));
      },
    );

    it.each([
      ['a year of MusicBrainz', 'to-confirm,1960,'],
      ['no match', 'to-confirm,,1965'],
      ['a confirmed year', 'auto-confirmed,,'],
    ])('copies %s over a `pending`, whatever file comes first', async (_, finished) => {
      const file = (cells: string): string => `${WITH_AI}A,One,1970,${link('T1')},${cells}\n`;
      save('a.csv', file('to-confirm,pending,1950'));
      save('b.csv', file(finished));
      save('c.csv', file('to-confirm,pending,1950'));
      await copySongYears(dir);

      expect([read('a.csv'), read('b.csv'), read('c.csv')]).toEqual(Array(3).fill(file(finished)));
    });

    it.each([
      ['a year of MusicBrainz', 'to-confirm,1973,unknown'],
      ['no match', 'to-confirm,,1965'],
    ])('copies %s over a `pending` of an earlier Collection year, in every order of the files', async (_, cells) => {
      const file = (year: number, rowCells: string): string => `${WITH_AI}A,One,${year},${link('T1')},${rowCells}\n`;
      const finished = file(2004, cells);
      const later = file(2010, 'to-confirm,1950,1950');
      const waiting = file(1990, 'to-confirm,pending,1980');

      for (const files of [
        [finished, later, waiting],
        [later, waiting, finished],
        [waiting, finished, later],
      ]) {
        files.forEach((text, index) => save(`${index}.csv`, text));
        await copySongYears(dir);
        expect(files.map((_text, index) => read(`${index}.csv`))).toEqual(Array(3).fill(finished));
      }
    });

    it('copies a `pending` with its AI answer to a row that is not checked', async () => {
      const file = (cells: string): string => `${WITH_AI}A,One,1970,${link('T1')},${cells}\n`;
      save('a.csv', file(',,'));
      save('b.csv', file('to-confirm,pending,1950'));
      await copySongYears(dir);

      expect(read('a.csv')).toBe(file('to-confirm,pending,1950'));
    });

    it('does not make a year `confirmed` because the row without a year has that status', async () => {
      save('a.csv', `${HEAD}A,One,,${link('T1')},confirmed\nA,One,1984,${link('T1')},\n`);
      await copySongYears(dir);

      expect(read('a.csv')).toBe(`${HEAD}A,One,1984,${link('T1')},\nA,One,1984,${link('T1')},\n`);
    });

    it('leaves out a song with a `confirmed` row whose year the game cannot read, and copies the other songs', async () => {
      const first = `${HEAD}A,One,1970,${link('T1')},auto-confirmed\nB,Two,1980,${link('T2')},auto-confirmed\n`;
      save('a.csv', first);
      save('b.csv', `${HEAD}A,One,1984,${link('T1')},\nB,Two,1999,${link('T2')},\n`);
      save('c.csv', `${HEAD}A,One,1985?,${link('T1')},confirmed\n`);
      await copySongYears(dir);

      expect(read('a.csv')).toBe(first);
      expect(read('b.csv')).toBe(`${HEAD}A,One,1984,${link('T1')},\nB,Two,1980,${link('T2')},auto-confirmed\n`);
      expect(read('c.csv')).toBe(`${HEAD}A,One,1985?,${link('T1')},confirmed\n`);
    });

    it('leaves out a song with `confirmed` rows of different years, until a host save makes them equal', async () => {
      const first = `${HEAD}A,One,1984,${link('T1')},confirmed\nB,Two,1980,${link('T2')},confirmed\n`;
      const second = `${HEAD}A,One,1950,${link('T1')},confirmed\nA,One,1999,${link('T1')},\nB,Two,1999,${link('T2')},\n`;
      save('a.csv', first);
      save('b.csv', second);
      await copySongYears(dir);

      expect(read('a.csv')).toBe(first);
      expect(read('b.csv')).toBe(second.replace(`1999,${link('T2')},`, `1980,${link('T2')},confirmed`));

      await writeConfirmedYear({ dir, songId: 'T1', year: 1984 });
      expect(read('a.csv')).toBe(first);
      expect(read('b.csv')).toBe(
        `${HEAD}A,One,1984,${link('T1')},confirmed\nA,One,1984,${link('T1')},confirmed\nB,Two,1980,${link('T2')},confirmed\n`,
      );
    });

    it('writes nothing when the rows of every song agree, so a read-only folder is no error', async () => {
      const text = `${HEAD}A,One,"1984",${link('T1')},maybe\nA,One,1984,${link('T1')},\nB,Two,,${link('T2')},\n`;
      save('a.csv', text);
      chmodSync(dir, 0o555);
      await copySongYears(dir);

      expect(read('a.csv')).toBe(text);
    });

    it('writes each file once, however many songs differ', async () => {
      const ids = Array.from({ length: 30 }, (_, index) => `T${index}`);
      save('a.csv', HEAD + ids.map((id) => `A,${id},1970,${link(id)},\n`).join(''));
      save('b.csv', HEAD + ids.map((id) => `A,${id},1980,${link(id)},\n`).join(''));
      const rename = jest.spyOn(fsPromises, 'rename');
      await copySongYears(dir);

      expect(read('b.csv')).toBe(read('a.csv'));
      expect(rename.mock.calls.map(([, file]) => path.basename(String(file)))).toEqual(['b.csv']);
    });

    it('copies thousands of songs in one step', async () => {
      const ids = Array.from({ length: 3000 }, (_, index) => `T${index}`);
      save('a.csv', HEAD + ids.map((id) => `A,${id},1970,${link(id)},\n`).join(''));
      save('b.csv', HEAD + ids.map((id) => `A,${id},1980,${link(id)},\n`).join(''));
      await copySongYears(dir);

      expect(read('b.csv')).toBe(read('a.csv'));
      expect(logLines()).toHaveLength(ids.length + 1);
    });

    it('changes no year when the log cannot be written', async () => {
      save('a.csv', `year,spotify\n1970,${link('T1')}\n`);
      save('b.csv', `year,spotify\n1980,${link('T1')}\n`);
      mkdirSync(path.join(dir, 'year-changes.log'));

      await expect(copySongYears(dir)).rejects.toMatchObject({ code: 'EISDIR' });
      expect(read('b.csv')).toBe(`year,spotify\n1980,${link('T1')}\n`);
    });

    it('finishes a write that failed between two files', async () => {
      save('a.csv', `year,spotify\n1980,${link('T1')}\n`);
      save('b.csv', `year,spotify\n1980,${link('T1')}\n`);
      const { rename } = fsPromises;
      jest.spyOn(fsPromises, 'rename').mockImplementationOnce(rename).mockRejectedValueOnce(new Error('busy'));
      await expect(writeCheckedYear(dir, 'T1', autoConfirmed(1980))).rejects.toThrow('1 of 2 files');
      expect(read('b.csv')).not.toContain('auto-confirmed');
      await copySongYears(dir);

      expect(read('b.csv')).toBe(read('a.csv'));
      expect(read('b.csv')).toContain('auto-confirmed');
    });
  });
});

describe('a row that has only a Song file', () => {
  const FILE = 'zesp\u00f3\u0142\\"\u017b\u00f3\u0142\u0107", live.mp3';
  const cell = `"${FILE.replaceAll('"', '""')}"`;
  const BOM = '\ufeff';
  let dir: string;
  let csv: string;

  const text = (): string => readFileSync(csv, 'utf8');

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'collection-file-'));
    csv = path.join(dir, 'files.csv');
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  it('gets a confirmed year, and the rest of the file stays the same', async () => {
    const rest = `Kto\u015b,"Inna, piosenka",1999,,inne/a.mp3, note \r\nX,Y,2001,${link('T1')},,\r\n`;
    writeFileSync(csv, `${BOM}artist,title,year,spotify,file,extra\r\nA,B,1980,,${cell},"x ""y"""\r\n${rest}`);

    expect(await writeConfirmedYear({ dir, songId: songIdOf({ file: FILE })!, year: 1975 })).toBe(1);
    expect(text()).toBe(
      `${BOM}artist,title,year,spotify,file,extra,status\r\nA,B,1975,,${cell},"x ""y""",confirmed\r\n${rest}`,
    );
  });

  it('gets the result of a Year check, also when a no-break space follows the path', async () => {
    writeFileSync(csv, `year,file\n1980,rock/a.mp3\u00a0\n1990,rock/b.mp3\n`);
    const checked: CheckedYear = {
      lookedUpYear: 1980,
      year: 1980,
      yearStatus: 'to-confirm',
      proposedMusicBrainz: 1978,
      proposedAi: 'unknown',
    };

    expect(await writeCheckedYear(dir, songIdOf({ file: 'rock/a.mp3' })!, checked)).toBe(true);
    expect(text()).toBe(
      'year,file,status,proposed_musicbrainz,proposed_ai\n1980,rock/a.mp3\u00a0,to-confirm,1978,unknown\n1990,rock/b.mp3\n',
    );
  });

  it('gets the year of its repeat only when the app reads the `file` column', async () => {
    const before = 'year,file\n1980,rock/a.mp3\n1970,rock\\a.mp3\n';
    writeFileSync(csv, before);

    await copySongYears(dir);
    expect(text()).toBe(before);

    await copySongYears(dir, { hasSongFiles: true });
    expect(text()).toBe('year,file\n1970,rock/a.mp3\n1970,rock\\a.mp3\n');
  });
});
