import { readdir, realpath, stat } from 'fs/promises';
import path from 'path';

import { MAX_SONG_TEXT } from '../../shared/songs';
import { songFilePathOf } from '../collections/songId';
import { toSongFileCover, type SongFileCover } from './coverImage';

/** What the tags of a Song file give. A missing field: the tags do not have it. */
export type SongFileData = { title?: string; artist?: string; year?: number };

/** Gets an absolute path. Rejects when the file is broken. The year is as it is in the tags, so it can be any number. */
export type ReadTags = (filePath: string) => Promise<SongFileData>;

/** Gets an absolute path. Gives the bytes of the embedded cover, null without one. Rejects when the file is broken. */
export type ReadCover = (filePath: string) => Promise<Uint8Array | null>;

const YEAR_MIN = 1_000;
const YEAR_MAX = 9_999;
const MUSIC_FILE_TYPES = ['.mp3', '.flac', '.m4a', '.aac', '.ogg', '.opus', '.wav'];

const hasMusicFileType = (file: string): boolean => MUSIC_FILE_TYPES.includes(path.extname(file).toLowerCase());

const isInside = (folder: string, file: string): boolean => {
  const relative = path.relative(folder, file);

  return !path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..';
};

const realEntry = (folder: string, name: string): Promise<string> =>
  realpath(path.join(folder, name)).catch(async (error: unknown) => {
    const sameName = (await readdir(folder)).find((entry) => entry.normalize('NFC') === name.normalize('NFC'));

    if (sameName === undefined) {
      throw error;
    }

    return realpath(path.join(folder, sameName));
  });

const findInFolder = async (dir: string, file: string): Promise<string | null> => {
  const names = file.split('/');

  if (path.isAbsolute(file) || file.includes('\0') || names.includes('..') || !hasMusicFileType(file)) {
    return null;
  }

  const root = await realpath(dir);
  let found = root;

  for (const name of names) {
    found = await realEntry(found, name);

    if (!isInside(root, found)) {
      return null;
    }
  }

  return hasMusicFileType(found) && (await stat(found)).isFile() ? found : null;
};

const codeOf = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : String(error);

const isFourDigitYear = (year: number | undefined): boolean =>
  year !== undefined && Number.isInteger(year) && year >= YEAR_MIN && year <= YEAR_MAX;

/** One line of at most `MAX_SONG_TEXT`: a file from a stranger can have any text. `Cs` is half of a cut character. */
const cleanText = (text = ''): string =>
  text
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim()
    .slice(0, MAX_SONG_TEXT)
    .replace(/\p{Cs}/gu, '')
    .trim();

const toSongFileData = (tags: SongFileData): SongFileData => {
  const title = cleanText(tags.title);
  const artist = cleanText(tags.artist);

  return {
    ...(title && { title }),
    ...(artist && { artist }),
    ...(isFourDigitYear(tags.year) && { year: tags.year }),
  };
};

/** The Song files in `dir` (`MUSIC_DIR`). */
export const createSongFiles = ({
  dir,
  readTags,
  readCover = async () => null,
}: {
  dir: string;
  readTags: ReadTags;
  /** Default: no Song file has a cover. */
  readCover?: ReadCover;
}) => {
  const loggedFiles = new Set<string>();
  const loggedTags = new Set<string>();

  const logOnce = (logged: Set<string>, file: string, problem: string): void => {
    if (logged.has(file)) {
      return;
    }

    logged.add(file);
    console.warn(`[music-party] ${problem}`);
  };

  const logUnusedFile = (file: string, reason: string): void =>
    logOnce(loggedFiles, file, `Song file ${JSON.stringify(file)} is not used: ${reason}`);

  const logBroken = (part: 'tags' | 'cover', file: string, error: unknown): void =>
    logOnce(
      loggedTags,
      file,
      `The ${part} of the Song file ${JSON.stringify(file)} cannot be read: ${JSON.stringify(String(error))}`,
    );

  const find = async (file: string): Promise<string | null> => {
    const songFile = songFilePathOf(file);

    try {
      const found = await findInFolder(dir, songFile);

      if (found === null) {
        logUnusedFile(songFile, 'it is outside MUSIC_DIR or is not a music file');
      }

      return found;
    } catch (error) {
      logUnusedFile(songFile, codeOf(error));

      return null;
    }
  };

  return {
    /**
     * The absolute path without links, for the `file` of a Song. Null when the file is missing, cannot be read, is
     * outside `dir` or is not a music file: the log gets each such file once. Letters match in both Unicode forms.
     */
    find,
    /**
     * The title, the artist and the year from the tags. Null when `find` gives null or the tags are broken: the log gets
     * each file with broken tags once.
     */
    data: async (file: string): Promise<SongFileData | null> => {
      const found = await find(file);

      return found === null
        ? null
        : readTags(found)
            .then(toSongFileData)
            .catch((error: unknown) => {
              logBroken('tags', songFilePathOf(file), error);

              return null;
            });
    },
    /**
     * The cover that is stored in the file. Null when `find` gives null, without a cover, or when the cover is broken,
     * too big or of another type: the log gets each such file once.
     */
    cover: async (file: string): Promise<SongFileCover | null> => {
      const found = await find(file);

      if (found === null) {
        return null;
      }

      const songFile = songFilePathOf(file);

      try {
        const bytes = await readCover(found);
        const cover = bytes && toSongFileCover(bytes);

        if (bytes && !cover) {
          logOnce(
            loggedTags,
            songFile,
            `The cover of the Song file ${JSON.stringify(songFile)} is not used: it must be JPEG, PNG or WebP, at most 5 MB`,
          );
        }

        return cover;
      } catch (error) {
        logBroken('cover', songFile, error);

        return null;
      }
    },
  };
};
