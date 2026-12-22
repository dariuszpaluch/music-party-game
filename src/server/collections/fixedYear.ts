import { randomUUID } from 'crypto';
import { readdir, readFile, rename, rm, stat, writeFile } from 'fs/promises';
import path from 'path';

import { parseCollectionCsv, spotifyIdOf, YEAR_CHECKED_COLUMN } from './parseCsv';

const FIXED_MARK = 'yes';
const YEAR_COLUMN = 'year';
const UTF8_BOM = '\xEF\xBB\xBF';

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

const cellText = (text: string, { start, end }: Cell): string => {
  const raw = text.slice(start, end).trim();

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

/**
 * `text` is the file decoded as latin1, so every byte stays as it was. Sets the year and the `year_checked` mark of
 * every row of the song, and adds a missing column at the end of the header. Gives null when no row holds the song.
 */
export const setYearInCsv = (text: string, spotifyId: string, year: number): string | null => {
  const [header, ...records] = scanRecords(text);

  if (!header) {
    return null;
  }

  const names = header.cells.map((cell) => cellText(text, cell).replace(UTF8_BOM, '').toLowerCase());
  const linkCell = names.indexOf('spotify');
  const rows = records.filter(
    ({ cells }) => cells[linkCell] && spotifyIdOf(cellText(text, cells[linkCell])) === spotifyId,
  );

  if (linkCell < 0 || !rows.length) {
    return null;
  }

  const added = [YEAR_COLUMN, YEAR_CHECKED_COLUMN].filter((name) => !names.includes(name));
  const columns = [...names, ...added];
  const values = new Map([
    [columns.indexOf(YEAR_COLUMN), String(year)],
    [columns.indexOf(YEAR_CHECKED_COLUMN), FIXED_MARK],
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

  return applyChangesInTextOrder(text, [...headerChanges, ...rows.flatMap((row) => rowChanges(row, values))]);
};

const isWritable = (text: string, spotifyId: string): boolean => {
  try {
    const { rows, printed } = parseCollectionCsv(text);

    return !printed && rows.some((row) => row.spotifyId === spotifyId);
  } catch {
    return false;
  }
};

type FileChange = { file: string; bytes: Buffer };

const readChanges = async (dir: string, spotifyId: string, year: number): Promise<FileChange[]> => {
  const files = (await readdir(dir)).filter((name) => name.endsWith('.csv')).sort();
  const changes: FileChange[] = [];

  for (const name of files) {
    const file = path.join(dir, name);
    const bytes = await readFile(file);
    const next =
      isWritable(bytes.toString('utf8'), spotifyId) && setYearInCsv(bytes.toString('latin1'), spotifyId, year);

    if (next) {
      changes.push({ file, bytes: Buffer.from(next, 'latin1') });
    }
  }

  return changes;
};

const tempFileOf = (file: string): string =>
  path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);

type TempFile = { temp: string; file: string };

const writeTempFiles = async (changes: FileChange[]): Promise<TempFile[]> => {
  const temps = changes.map(({ file }) => ({ temp: tempFileOf(file), file }));

  try {
    for (const [index, { file, bytes }] of changes.entries()) {
      const { mode } = await stat(file);
      await writeFile(temps[index].temp, bytes, { mode, flush: true });
    }
  } catch (error) {
    await Promise.all(temps.map(({ temp }) => rm(temp, { force: true })));

    throw error;
  }

  return temps;
};

const writeInFiles = async (dir: string, spotifyId: string, year: number): Promise<number> => {
  const temps = await writeTempFiles(await readChanges(dir, spotifyId, year));

  for (const { temp, file } of temps) {
    await rename(temp, file);
  }

  return temps.length;
};

let writeQueue: Promise<unknown> = Promise.resolve();

/**
 * Writes the Fixed year into every collection file that holds the song, except printed and broken ones. Each file is
 * written to a temp file in the same folder and renamed over the old one. Writes run one at a time, in call order.
 * Gives the number of files written. Throws the file system error (e.g. `EACCES`, `EROFS`) of a file it cannot read or
 * write; then no file changes.
 */
export const writeFixedYear = (dir: string, spotifyId: string, year: number): Promise<number> => {
  const write = writeQueue.then(() => writeInFiles(dir, spotifyId, year));
  writeQueue = write.catch(() => undefined);

  return write;
};
