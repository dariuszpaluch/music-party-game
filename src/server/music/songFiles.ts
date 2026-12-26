import { readdir, realpath, stat } from 'fs/promises';
import path from 'path';

import { songFilePathOf } from '../collections/songId';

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

/** The Song files in `dir` (`MUSIC_DIR`). */
export const createSongFiles = ({ dir }: { dir: string }) => {
  const loggedFiles = new Set<string>();

  const logOnce = (file: string, reason: string): void => {
    if (loggedFiles.has(file)) {
      return;
    }

    loggedFiles.add(file);
    console.warn(`[music-party] Song file ${JSON.stringify(file)} is not used: ${reason}`);
  };

  return {
    /**
     * The absolute path without links, for the `file` of a Song. Null when the file is missing, cannot be read, is
     * outside `dir` or is not a music file: the log gets each such file once. Letters match in both Unicode forms.
     */
    find: async (file: string): Promise<string | null> => {
      const songFile = songFilePathOf(file);

      try {
        const found = await findInFolder(dir, songFile);

        if (found === null) {
          logOnce(songFile, 'it is outside MUSIC_DIR or is not a music file');
        }

        return found;
      } catch (error) {
        logOnce(songFile, codeOf(error));

        return null;
      }
    },
  };
};
