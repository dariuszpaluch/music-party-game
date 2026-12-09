import { readdir, readFile } from 'fs/promises';
import path from 'path';

import { EDITIONS, type EditionCode } from '../../shared/decks';
import { parseEditionCsv, type DeckRow } from './parseCsv';

/** One edition read from the folder. A missing or unreadable file gives `available: false` and no rows; `broken` marks a file that is there but cannot be parsed. */
export type LoadedEdition = {
  code: EditionCode;
  available: boolean;
  broken: boolean;
  rows: DeckRow[];
  skipped: number;
};

/** Parses one file; a malformed one makes only its own edition unavailable. */
const parseOrBroken = (code: EditionCode, text: string): LoadedEdition => {
  try {
    return { code, available: true, broken: false, ...parseEditionCsv(text) };
  } catch (error) {
    console.error(`[music-party] Deck file of ${code} cannot be read:`, error instanceof Error ? error.message : error);
    return { code, available: false, broken: true, rows: [], skipped: 0 };
  }
};

/**
 * Reads the CSV of every edition from the decks folder, matched by the `aaaeNNNN-` file name prefix.
 * A missing folder or file is not an error: the editions are just not available.
 * @param dir - Folder with the CSV files (`DECKS_DIR`).
 * @returns all 12 editions in list order, and whether the folder exists.
 */
export const loadEditions = async (dir: string): Promise<{ folderFound: boolean; editions: LoadedEdition[] }> => {
  const files = await readdir(dir).catch(() => undefined);
  const editions = await Promise.all(
    EDITIONS.map(async ({ code }): Promise<LoadedEdition> => {
      const file = files?.find((name) => name.startsWith(`${code}-`) && name.endsWith('.csv'));
      const text = file && (await readFile(path.join(dir, file), 'utf8').catch(() => undefined));
      return text === undefined || text === ''
        ? { code, available: false, broken: false, rows: [], skipped: 0 }
        : parseOrBroken(code, text);
    }),
  );
  return { folderFound: files !== undefined, editions };
};
