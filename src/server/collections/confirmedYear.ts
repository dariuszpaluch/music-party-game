import { randomUUID } from 'crypto';
import { readdir, readFile, rename, rm, stat, writeFile } from 'fs/promises';
import path from 'path';

import { mergeRepeats, parseCollectionRows, type CollectionFileRow } from './parseCsv';
import { setYearInFile } from './setYearInCsv';
import { findSongYears, findUnevenSongs, type SongYear } from './songYear';
import { appendYearChanges, YEAR_CHANGE_LOG, type YearChange } from './yearChangeLog';

const READ_ONLY_ERRORS = ['EACCES', 'EPERM', 'EROFS'];

/** For an error of the writes in this module. */
export const isReadOnlyError = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && READ_ONLY_ERRORS.includes(String(error.code));

type CollectionFile = { name: string; bytes: Buffer; rows: CollectionFileRow[] };
type SongFile = { file: string; temp: string; bytes: Buffer; next: Buffer; yearChanges: YearChange[] };
type YearWrite = { author: YearChange['author']; songYears: ReadonlyMap<string, SongYear> };

/** No rows for a broken file. */
const rowsOf = (text: string): CollectionFileRow[] => {
  try {
    return parseCollectionRows(text).rows;
  } catch {
    return [];
  }
};

const tempFileOf = (file: string): string =>
  path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);

const readFiles = async (dir: string): Promise<CollectionFile[]> => {
  const names = (await readdir(dir)).filter((name) => name.endsWith('.csv')).sort();
  const files: CollectionFile[] = [];

  for (const name of names) {
    const bytes = await readFile(path.join(dir, name));
    files.push({ name, bytes, rows: rowsOf(bytes.toString('utf8')) });
  }

  return files;
};

const allRows = (files: CollectionFile[]): CollectionFileRow[] => files.flatMap(({ rows }) => rows);

const toSongFile = (dir: string, { name, bytes, rows }: CollectionFile, { author, songYears }: YearWrite): SongFile => {
  const file = path.join(dir, name);
  const yearChanges: YearChange[] = [];
  let text = bytes.toString('latin1');

  for (const { spotifyId, artist, title } of mergeRepeats(rows)) {
    const songYear = songYears.get(spotifyId);

    if (!songYear) {
      continue;
    }

    const next = setYearInFile({ name, text }, spotifyId, songYear);
    text = next.text;

    if (next.oldYears.length) {
      const oldYear = next.oldYears.join(',');
      yearChanges.push({ author, file: name, oldYear, newYear: songYear.year, spotifyId, artist, title });
    }
  }

  return { file, temp: tempFileOf(file), bytes, next: Buffer.from(text, 'latin1'), yearChanges };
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

const logYears = (dir: string, files: SongFile[]): Promise<void> =>
  appendYearChanges(
    dir,
    files.flatMap(({ yearChanges }) => yearChanges),
    new Date(),
  );

const replaceFiles = async (files: SongFile[], afterwards: (replaced: SongFile[]) => Promise<void>): Promise<void> => {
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
    await afterwards(replaced);
  }
};

const logHostYears = (dir: string, replaced: SongFile[]): Promise<void> =>
  logYears(dir, replaced).catch((error: unknown) =>
    console.error(`[music-party] The year is saved, but ${YEAR_CHANGE_LOG} has no line for it:`, error),
  );

const writeSongYears = async (dir: string, files: CollectionFile[], write: YearWrite): Promise<void> => {
  const changed = files.map((file) => toSongFile(dir, file, write)).filter(({ bytes, next }) => !next.equals(bytes));

  try {
    await writeTempFiles(changed);

    if (write.author === 'year-check') {
      await logYears(dir, changed);
      await replaceFiles(changed, async () => undefined);
    } else {
      await replaceFiles(changed, (replaced) => logHostYears(dir, replaced));
    }
  } catch (error) {
    await removeTempFiles(changed);

    throw error;
  }
};

type WriteOptions = {
  /** Writes nothing when a row of the song already has a year with the status `confirmed`. */
  keepConfirmed?: boolean;
};

let writeQueue: Promise<unknown> = Promise.resolve();

const inWriteQueue = <T>(write: () => Promise<T>): Promise<T> => {
  const result = writeQueue.then(write);
  writeQueue = result.catch(() => undefined);

  return result;
};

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
  { keepConfirmed = false }: WriteOptions = {},
): Promise<number> =>
  inWriteQueue(async () => {
    const files = await readFiles(dir);
    const isConfirmed = findSongYears(allRows(files)).get(spotifyId)?.yearStatus === 'confirmed';

    if (!keepConfirmed || !isConfirmed) {
      const songYears = new Map([[spotifyId, { year, yearStatus: 'confirmed' as const }]]);
      await writeSongYears(dir, files, { author: 'host', songYears });
    }

    return files.filter(({ rows }) => rows.some((row) => row.spotifyId === spotifyId)).length;
  });

/**
 * Writes `year` and the status `auto-confirmed` to every row of the song, in the same queue as `writeConfirmedYear` and
 * with the same errors. `year` is the year that the Year check confirmed. Writes nothing and gives false when the files
 * have another year for the song by now, or a `confirmed` one. The change log gets its lines before a file changes:
 * when the log write fails, it throws and no file changed.
 */
export const writeAutoConfirmedYear = (dir: string, spotifyId: string, year: number): Promise<boolean> =>
  inWriteQueue(async () => {
    const files = await readFiles(dir);
    const songYear = findSongYears(allRows(files)).get(spotifyId);

    if (songYear?.year !== year || songYear.yearStatus === 'confirmed') {
      return false;
    }

    const songYears = new Map([[spotifyId, { year, yearStatus: 'auto-confirmed' as const }]]);
    await writeSongYears(dir, files, { author: 'year-check', songYears });

    return true;
  });

/**
 * Copies the year and the status of the strongest row of each song to its rows that differ, in all files. Writes each
 * file once. The queue, the errors and the change log are as in `writeAutoConfirmedYear`.
 */
export const copySongYears = (dir: string): Promise<void> =>
  inWriteQueue(async () => {
    const files = await readFiles(dir);
    await writeSongYears(dir, files, { author: 'year-check', songYears: findUnevenSongs(allRows(files)) });
  });
