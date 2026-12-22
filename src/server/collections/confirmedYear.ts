import { randomUUID } from 'crypto';
import { readdir, readFile, rename, rm, stat, writeFile } from 'fs/promises';
import path from 'path';

import {
  parseCollectionCsv,
  readCsvCells,
  spotifyIdOf,
  STATUS_COLUMN,
  type CollectionFileRow,
  type SongYearStatus,
} from './parseCsv';
import { appendYearChanges, YEAR_CHANGE_LOG, type YearChange } from './yearChangeLog';

const CONFIRMED: SongYearStatus = 'confirmed';
const YEAR_COLUMN = 'year';

type Cell = { start: number; end: number };
type CsvRecord = { cells: Cell[]; end: number };

const scanRecords = (text: string): CsvRecord[] => {
  const records: CsvRecord[] = [];
  let cells: Cell[] = [];
  let start = 0;
  let isQuoted = false;

  for (let at = 0; at <= text.length; at += 1) {
    const char = text[at];

    if (isQuoted) {
      if (char === '"' && text[at + 1] === '"') {
        at += 1;
      } else if (char === '"') {
        isQuoted = false;
      }

      continue;
    }

    if (char === '"') {
      isQuoted = true;
    } else if (char === ',') {
      cells.push({ start, end: at });
      start = at + 1;
    } else if (char === '\n' || char === '\r' || at === text.length) {
      cells.push({ start, end: at });
      records.push({ cells, end: at });
      cells = [];
      at += char === '\r' && text[at + 1] === '\n' ? 1 : 0;
      start = at + 1;
    }
  }

  return records;
};

/** Decoded as UTF-8, where `trim` also removes a BOM in front of the quotes. */
const quotedText = (text: string, { start, end }: Cell): string =>
  Buffer.from(text.slice(start, end), 'latin1').toString('utf8').trim();

const cellText = (text: string, cell: Cell): string => {
  const raw = quotedText(text, cell);

  return raw.startsWith('"') ? raw.slice(1, -1).replaceAll('""', '"') : raw;
};

type Change = { at: number; remove: number; insert: string };

const rowChanges = (record: CsvRecord, values: ReadonlyMap<number, string>): Change[] => {
  const { cells } = record;
  const replaced = [...values]
    .filter(([column]) => column < cells.length)
    .map(([column, value]) => ({
      at: cells[column].start,
      remove: cells[column].end - cells[column].start,
      insert: value,
    }));
  const lastColumn = Math.max(...values.keys());

  if (lastColumn < cells.length) {
    return replaced;
  }

  const tail = Array.from(
    { length: lastColumn - cells.length + 1 },
    (_, index) => values.get(cells.length + index) ?? '',
  );

  return [
    ...replaced,
    {
      at: record.end,
      remove: 0,
      insert: tail.map((value) => `,${value}`).join(''),
    },
  ];
};

const applyChangesInTextOrder = (text: string, changesInTextOrder: Change[]): string =>
  [...changesInTextOrder]
    .reverse()
    .sort((a, b) => b.at - a.at)
    .reduce((current, { at, remove, insert }) => current.slice(0, at) + insert + current.slice(at + remove), text);

const lineOf = (text: string, at: number): number => text.slice(0, at).split(/\r\n|\r|\n/).length;

/** A new column gives a meaning to the cells after the last column, and the write would replace them. */
const refuseTextAfterLastColumn = (text: string, header: CsvRecord, records: CsvRecord[]): void => {
  const extra = records.flatMap(({ cells }) => cells.slice(header.cells.length)).find((cell) => cellText(text, cell));

  if (extra) {
    throw new Error(`Line ${lineOf(text, extra.start)} has text after the last column, so no column can be added`);
  }
};

/**
 * `text` is the file decoded as latin1, so every byte stays as it was. Sets the year and the status `confirmed` of
 * every row of the song, and adds a missing column at the end of the header. `oldYears` are the different years
 * it replaced, empty when no year changed. Gives null when no row holds the song. Throws when a column is missing and a
 * row of any song has text after the last column.
 */
export const setYearInCsv = (
  text: string,
  spotifyId: string,
  year: number,
): { text: string; oldYears: string[] } | null => {
  // The reader skips blank lines, also before the header.
  const [header, ...records] = scanRecords(text).filter(
    ({ cells }) => cells.length > 1 || quotedText(text, cells[0]) !== '',
  );

  if (!header) {
    return null;
  }

  const names = header.cells.map((cell) => cellText(text, cell).trim().toLowerCase());

  // Of two columns with the same name, the reader takes the last one that the row has.
  const valueOf = ({ cells }: CsvRecord, name: string): string => {
    const cell = cells.filter((_, column) => names[column] === name).at(-1);

    return cell ? cellText(text, cell) : '';
  };

  const rows = records.filter((record) => spotifyIdOf(valueOf(record, 'spotify')) === spotifyId);

  if (!rows.length) {
    return null;
  }

  const added = [YEAR_COLUMN, STATUS_COLUMN].filter((name) => !names.includes(name));

  if (added.length) {
    refuseTextAfterLastColumn(text, header, records);
  }

  const columns = [...names, ...added];
  const values = new Map([
    [columns.lastIndexOf(YEAR_COLUMN), String(year)],
    [columns.lastIndexOf(STATUS_COLUMN), CONFIRMED],
  ]);
  const headerChanges: Change[] = added.length
    ? [
        {
          at: header.end,
          remove: 0,
          insert: added.map((name) => `,${name}`).join(''),
        },
      ]
    : [];

  const years = rows.map((row) => valueOf(row, YEAR_COLUMN));

  return {
    text: applyChangesInTextOrder(text, [...headerChanges, ...rows.flatMap((row) => rowChanges(row, values))]),
    oldYears: [...new Set(years)].filter((oldYear) => oldYear !== String(year)),
  };
};

const findRow = (text: string, spotifyId: string): CollectionFileRow | undefined => {
  try {
    return parseCollectionCsv(text).rows.find((row) => row.spotifyId === spotifyId);
  } catch {
    return undefined;
  }
};

const hasSameCells = (row: string[], other: string[]): boolean =>
  Array.from({ length: Math.max(row.length, other.length) }).every(
    (_, column) => (row[column] ?? '') === (other[column] ?? ''),
  );

/** There is no backup of the files, so the reader checks the new text before it replaces the old one. */
const isOnlyYearChanged = (before: string, after: string, spotifyId: string, year: number): boolean => {
  const old = readCsvCells(before);
  const { names, rows } = readCsvCells(after);
  const written = new Map([
    [names.lastIndexOf(YEAR_COLUMN), String(year)],
    [names.lastIndexOf(STATUS_COLUMN), CONFIRMED],
  ]);

  const expectedRow = (row: string[]): string[] => {
    const link = row.filter((_, column) => names[column] === 'spotify').at(-1) ?? '';

    return spotifyIdOf(link) === spotifyId
      ? Array.from(
          { length: Math.max(names.length, row.length) },
          (_, column) => written.get(column) ?? row[column] ?? '',
        )
      : row;
  };

  return (
    !written.has(-1) &&
    hasSameCells(names.slice(0, old.names.length), old.names) &&
    rows.length === old.rows.length &&
    rows.every((row, index) => hasSameCells(row, expectedRow(old.rows[index])))
  );
};

const setYearInFile = (name: string, bytes: Buffer, spotifyId: string, year: number) => {
  try {
    const next = setYearInCsv(bytes.toString('latin1'), spotifyId, year);

    if (!next) {
      throw new Error('The game reads the song from this file, but the writer does not find its row');
    }

    const written = Buffer.from(next.text, 'latin1').toString('utf8');

    if (!isOnlyYearChanged(bytes.toString('utf8'), written, spotifyId, year)) {
      throw new Error('The write would change more than the year and the status of the song');
    }

    return next;
  } catch (error) {
    throw new Error(`${name} is not written: ${error instanceof Error ? error.message : String(error)}`);
  }
};

type FoundFile = { name: string; bytes: Buffer; row: CollectionFileRow };
type SongFile = { file: string; temp: string; bytes: Buffer; next: Buffer; yearChanges: YearChange[] };

const tempFileOf = (file: string): string =>
  path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);

const findFiles = async (dir: string, spotifyId: string): Promise<FoundFile[]> => {
  const names = (await readdir(dir)).filter((name) => name.endsWith('.csv')).sort();
  const found: FoundFile[] = [];

  for (const name of names) {
    const bytes = await readFile(path.join(dir, name));
    const row = findRow(bytes.toString('utf8'), spotifyId);

    if (row) {
      found.push({ name, bytes, row });
    }
  }

  return found;
};

const toSongFile = (dir: string, { name, bytes, row }: FoundFile, year: number): SongFile => {
  const file = path.join(dir, name);
  const { spotifyId, artist, title } = row;
  const next = setYearInFile(name, bytes, spotifyId, year);
  const change = { author: 'host', file: name, newYear: year, spotifyId, artist, title } as const;

  return {
    file,
    temp: tempFileOf(file),
    bytes,
    next: Buffer.from(next.text, 'latin1'),
    yearChanges: next.oldYears.length ? [{ ...change, oldYear: next.oldYears.join(',') }] : [],
  };
};

const removeTempFiles = async (files: SongFile[]): Promise<void> => {
  await Promise.allSettled(files.map(({ temp }) => rm(temp, { force: true })));
};

const writeTempFiles = async (files: SongFile[]): Promise<void> => {
  for (const { file, temp, next } of files) {
    const { mode } = await stat(file);
    await writeFile(temp, next, { mode, flush: true });
  }
};

const logChangedYears = (dir: string, replaced: SongFile[]): Promise<void> =>
  appendYearChanges(
    dir,
    replaced.flatMap(({ yearChanges }) => yearChanges),
    new Date(),
  ).catch((error: unknown) =>
    console.error(`[music-party] The year is saved, but ${YEAR_CHANGE_LOG} has no line for it:`, error),
  );

const replaceFiles = async (dir: string, files: SongFile[]): Promise<void> => {
  const replaced: SongFile[] = [];

  try {
    for (const songFile of files) {
      await rename(songFile.temp, songFile.file);
      replaced.push(songFile);
    }
  } catch (error) {
    throw replaced.length
      ? new Error(`The year is only in ${replaced.length} of ${files.length} files`, { cause: error })
      : error;
  } finally {
    await logChangedYears(dir, replaced);
  }
};

type WriteOptions = {
  /** Writes nothing when a row of the song already has a year with the status `confirmed`. */
  keepConfirmed?: boolean;
};

const writeInFiles = async (
  dir: string,
  spotifyId: string,
  year: number,
  { keepConfirmed = false }: WriteOptions,
): Promise<number> => {
  const found = await findFiles(dir, spotifyId);

  if (keepConfirmed && found.some(({ row }) => row.yearStatus === CONFIRMED && row.year !== undefined)) {
    return found.length;
  }

  const songFiles = found.map((foundFile) => toSongFile(dir, foundFile, year));
  const changed = songFiles.filter(({ bytes, next }) => !next.equals(bytes));

  try {
    await writeTempFiles(changed);
    await replaceFiles(dir, changed);
  } catch (error) {
    await removeTempFiles(changed);

    throw error;
  }

  return songFiles.length;
};

let writeQueue: Promise<unknown> = Promise.resolve();

/**
 * Writes the year and the status `confirmed` into every collection file that holds the song, except broken ones. Each
 * file is written to a temp file in the same folder and renamed over the old one. Writes run one at a time, in call
 * order. Each file where the year changed gets a line in the change log. When the log write fails, the year stays saved
 * and only the server log has the error.
 *
 * Gives the number of files that hold the song. Throws the file system error (e.g. `EACCES`, `EROFS`) of a file it
 * cannot read or write, or an error without a `code` that names a file it refuses (the write would damage other text);
 * then no file changed. When some files changed before the error, it throws an error without a `code`, with the file
 * system error as its cause: a new call writes the rest.
 */
export const writeConfirmedYear = (
  dir: string,
  spotifyId: string,
  year: number,
  options: WriteOptions = {},
): Promise<number> => {
  const write = writeQueue.then(() => writeInFiles(dir, spotifyId, year, options));
  writeQueue = write.catch(() => undefined);

  return write;
};
