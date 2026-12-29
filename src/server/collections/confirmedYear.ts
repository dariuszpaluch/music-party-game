import { randomUUID } from 'crypto';
import { readdir, readFile, realpath, rename, rm, stat, writeFile } from 'fs/promises';
import path from 'path';

import { parseCollectionRows, type SongFilesOption } from './parseCsv';
import { setYearsInFile } from './setYearInCsv';
import {
  findSongYears,
  findUnevenSongs,
  hasFinishedResult,
  mergeRepeats,
  type CollectionFileRow,
  type SongYear,
  type SongYearStatus,
} from './songYear';
import { appendYearChanges, YEAR_CHANGE_LOG, type YearChange } from './yearChangeLog';

const READ_ONLY_ERRORS = ['EACCES', 'EPERM', 'EROFS'];

/** For an error of the writes in this module. */
export const isReadOnlyError = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && READ_ONLY_ERRORS.includes(String(error.code));

type FileRows = { rows: CollectionFileRow[]; skippedConfirmed: string[] };
type CollectionFile = FileRows & { name: string; file: string; bytes: Buffer };
type CollectionFileWrite = {
  name: string;
  file: string;
  temp: string;
  bytes: Buffer;
  next: Buffer;
  yearChanges: YearChange[];
};
type YearWrite = { author: YearChange['author']; songYears: ReadonlyMap<string, SongYear> };

const rowsOf = (text: string, options: SongFilesOption): FileRows => {
  try {
    return parseCollectionRows(text, options);
  } catch {
    return { rows: [], skippedConfirmed: [] };
  }
};

const tempFileOf = (file: string): string =>
  path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);

const readFiles = async (dir: string, options: SongFilesOption = { hasSongFiles: true }): Promise<CollectionFile[]> => {
  const names = (await readdir(dir)).filter((name) => name.endsWith('.csv')).sort();
  const files: CollectionFile[] = [];

  for (const name of names) {
    const file = await realpath(path.join(dir, name));
    const bytes = await readFile(file);
    files.push({ name, file, bytes, ...rowsOf(bytes.toString('utf8'), options) });
  }

  return files;
};

const allRows = (files: CollectionFile[]): CollectionFileRow[] => files.flatMap(({ rows }) => rows);

const allSkippedConfirmed = (files: CollectionFile[]): string[] =>
  files.flatMap(({ skippedConfirmed }) => skippedConfirmed);

const toFileWrite = (
  { name, file, bytes, rows }: CollectionFile,
  { author, songYears }: YearWrite,
): CollectionFileWrite => {
  const songs = mergeRepeats(rows).filter(({ songId }) => songYears.has(songId));

  if (!songs.length) {
    return { name, file, temp: tempFileOf(file), bytes, next: bytes, yearChanges: [] };
  }

  const songYearsOfFile = new Map(songs.map(({ songId }) => [songId, songYears.get(songId)!]));
  const { text, oldYears } = setYearsInFile({ name, text: bytes.toString('latin1') }, songYearsOfFile);
  const yearChanges = songs.flatMap(({ songId, artist, title }): YearChange[] => {
    const oldYear = oldYears.get(songId)!;
    const newYear = songYearsOfFile.get(songId)!.year;

    return oldYear.length ? [{ author, file: name, oldYear: oldYear.join(','), newYear, songId, artist, title }] : [];
  });

  return { name, file, temp: tempFileOf(file), bytes, next: Buffer.from(text, 'latin1'), yearChanges };
};

const removeTempFiles = async (files: CollectionFileWrite[]): Promise<void> => {
  await Promise.allSettled(files.map(({ temp }) => rm(temp, { force: true })));
};

const writeTempFile = async ({ file, temp }: CollectionFileWrite, content: Buffer): Promise<void> => {
  const { mode } = await stat(file);
  await writeFile(temp, content, { mode, flush: true });
};

const logYears = (dir: string, files: CollectionFileWrite[]): Promise<void> =>
  appendYearChanges(
    dir,
    files.flatMap(({ yearChanges }) => yearChanges),
    new Date(),
  );

const replaceFilesUntilFailure = async (
  files: CollectionFileWrite[],
): Promise<{ replaced: CollectionFileWrite[]; failure?: { error: unknown } }> => {
  const replaced: CollectionFileWrite[] = [];

  try {
    for (const fileWrite of files) {
      await rename(fileWrite.temp, fileWrite.file);
      replaced.push(fileWrite);
    }
  } catch (error) {
    return { replaced, failure: { error } };
  }

  return { replaced };
};

const restoreFiles = async (replaced: CollectionFileWrite[]): Promise<CollectionFileWrite[]> => {
  const notRestored: CollectionFileWrite[] = [];

  for (const fileWrite of replaced) {
    try {
      await writeTempFile(fileWrite, fileWrite.bytes);
      await rename(fileWrite.temp, fileWrite.file);
    } catch (error) {
      notRestored.push(fileWrite);
      console.error(`[music-party] The save failed, but ${fileWrite.name} keeps the new year:`, error);
    }
  }

  return notRestored;
};

const logHostYears = (dir: string, replaced: CollectionFileWrite[]): Promise<void> =>
  logYears(dir, replaced).catch((error: unknown) =>
    console.error(`[music-party] The year is saved, but ${YEAR_CHANGE_LOG} has no line for it:`, error),
  );

const writeSongYears = async (dir: string, files: CollectionFile[], write: YearWrite): Promise<void> => {
  const changed = files.map((file) => toFileWrite(file, write)).filter(({ bytes, next }) => !next.equals(bytes));

  try {
    for (const fileWrite of changed) {
      await writeTempFile(fileWrite, fileWrite.next);
    }

    if (write.author === 'year-check') {
      await logYears(dir, changed);
    }

    const { replaced, failure } = await replaceFilesUntilFailure(changed);
    const isPartialHostSave = failure !== undefined && write.author === 'host';
    const written = isPartialHostSave ? await restoreFiles(replaced) : replaced;

    if (write.author === 'host') {
      await logHostYears(dir, written);
    }

    if (failure) {
      throw written.length
        ? new Error(`The year is only in ${written.length} of ${changed.length} files`, { cause: failure.error })
        : failure.error;
    }
  } catch (error) {
    await removeTempFiles(changed);

    throw error;
  }
};

let writeQueue: Promise<unknown> = Promise.resolve();

const inWriteQueue = <T>(write: () => Promise<T>): Promise<T> => {
  const result = writeQueue.then(write);
  writeQueue = result.catch(() => undefined);

  return result;
};

/**
 * Writes the year and the status `confirmed` into every collection file that holds the song, except broken ones. The
 * Proposed years stay, but a `pending` of MusicBrainz goes away. Each file is written to a temp file in the same folder
 * and renamed over the old one. A link keeps pointing to its file. Writes run one at a time, in call order. Each file
 * where the year changed gets a line in the change log. When the log write fails, the year stays saved and only the
 * server log has the error.
 *
 * Gives the number of files that hold the song. Throws the file system error (e.g. `EACCES`, `EROFS`) of a file it
 * cannot read or write, or an error without a `code` that names a file it refuses (the write would damage other text);
 * then no file changed. When a file fails after others changed, those get their old bytes back. When that fails too, the
 * server log names the files that keep the new year, and it throws an error without a `code`, with the file system error
 * as its cause: a new call writes the rest.
 */
export const writeConfirmedYear = ({
  dir,
  songId,
  year,
  olderConfirmedYear = 'replace',
}: {
  dir: string;
  songId: string;
  year: number;
  /** `keep`: writes nothing when a row of the song already has a year with the status `confirmed`. */
  olderConfirmedYear?: 'replace' | 'keep';
}): Promise<number> =>
  inWriteQueue(async () => {
    const files = await readFiles(dir);
    const old = findSongYears(allRows(files)).get(songId);

    if (olderConfirmedYear === 'replace' || old?.yearStatus !== 'confirmed') {
      const songYear: SongYear = {
        year,
        yearStatus: 'confirmed',
        proposedMusicBrainz: old?.proposedMusicBrainz === 'pending' ? undefined : old?.proposedMusicBrainz,
        proposedAi: old?.proposedAi,
      };
      await writeSongYears(dir, files, { author: 'host', songYears: new Map([[songId, songYear]]) });
    }

    return files.filter(({ rows }) => rows.some((row) => row.songId === songId)).length;
  });

/** The result of a Year check. `lookedUpYear` is the year of the song before the check, `year` the one it has now. */
export type CheckedYear = SongYear & { yearStatus: Exclude<SongYearStatus, 'confirmed'>; lookedUpYear: number };

/**
 * Writes the result of a Year check to every row of the song, in the same queue as `writeConfirmedYear` and with the
 * same errors. It replaces an older status and older Proposed years. A write that fails part-way is not undone: the next
 * `copySongYears` makes the rows equal. An older, stronger result can then come back: repeat the check. Writes nothing
 * and gives false when the files have another year than `lookedUpYear` by now, or a `confirmed` row, also one with a
 * year that is not four digits. The same for an answer of AI alone (`pending`) about a song with a finished result. The
 * change log gets its lines before a file changes: when the log write fails, it throws and no file changed.
 */
export const writeCheckedYear = (dir: string, songId: string, checkedYear: CheckedYear): Promise<boolean> =>
  inWriteQueue(async () => {
    const files = await readFiles(dir);
    const songYear = findSongYears(allRows(files)).get(songId);
    const isConfirmed = songYear?.yearStatus === 'confirmed' || allSkippedConfirmed(files).includes(songId);

    if (songYear?.year !== checkedYear.lookedUpYear || isConfirmed) {
      return false;
    }

    if (checkedYear.proposedMusicBrainz === 'pending' && hasFinishedResult(songYear)) {
      return false;
    }

    await writeSongYears(dir, files, { author: 'year-check', songYears: new Map([[songId, checkedYear]]) });

    return true;
  });

/**
 * Copies the year, the status and the Proposed years of the strongest row of each song to its rows that differ, in all
 * files. Leaves out a song with a `confirmed` row whose year is not four digits, and a song with `confirmed` rows of
 * different years. Writes each file once. The queue, the
 * errors and the change log are as in `writeCheckedYear`. Without `hasSongFiles` it leaves out a song that has only a
 * Song file.
 */
export const copySongYears = (dir: string, { hasSongFiles = false }: SongFilesOption = {}): Promise<void> =>
  inWriteQueue(async () => {
    const files = await readFiles(dir, { hasSongFiles });
    await writeSongYears(dir, files, {
      author: 'year-check',
      songYears: findUnevenSongs(allRows(files), allSkippedConfirmed(files)),
    });
  });
