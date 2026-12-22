import { randomUUID } from 'crypto';
import { readdir, readFile, rename, rm, stat, writeFile } from 'fs/promises';
import path from 'path';

import { parseCollectionCsv, type CollectionFileRow } from './parseCsv';
import { setYearInFile } from './setYearInCsv';
import type { SongYearStatus } from './songYear';
import { appendYearChanges, YEAR_CHANGE_LOG, type YearChange } from './yearChangeLog';

const CONFIRMED: SongYearStatus = 'confirmed';

const findRow = (text: string, spotifyId: string): CollectionFileRow | undefined => {
  try {
    return parseCollectionCsv(text).rows.find((row) => row.spotifyId === spotifyId);
  } catch {
    return undefined;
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
