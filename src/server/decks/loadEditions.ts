import { readdir, readFile } from 'fs/promises';
import path from 'path';
import { z } from 'zod';

import type { EditionCode, EditionInfo } from '../../shared/decks';
import { parseEditionCsv, type DeckRow } from './parseCsv';

const DEFAULT_COLOR = '#B8B8C8';
const DEFAULT_ICON = 'disc';
/** An edition without `order` goes after the ones that have it. */
const LAST = Number.MAX_SAFE_INTEGER;

const infoSchema = z.object({
  name: z.string().trim().min(1).optional(),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
  icon: z.string().min(1).optional(),
  order: z.number().optional(),
});

/** One edition read from the folder. `broken` marks a CSV that cannot be parsed: it has no rows and is not available. */
export type LoadedEdition = EditionInfo & {
  available: boolean;
  broken: boolean;
  rows: DeckRow[];
  skipped: number;
};

/** A bad `.json` is logged and gives the defaults, so a typo in the description never hides the songs. */
const readInfo = async (dir: string, file: string): Promise<z.infer<typeof infoSchema>> => {
  const text = await readFile(path.join(dir, file), 'utf8').catch(() => undefined);

  if (text === undefined) {
    return {};
  }

  try {
    return infoSchema.parse(JSON.parse(text));
  } catch (error) {
    console.error(
      `[music-party] Deck description ${file} is not valid:`,
      error instanceof Error ? error.message : error,
    );

    return {};
  }
};

type EditionRows = Pick<LoadedEdition, 'available' | 'broken' | 'rows' | 'skipped' | 'printed'>;

/** Parses one CSV; an empty or unreadable file is not available, a malformed one is broken. Only its own edition. */
const readRows = async (dir: string, file: string): Promise<EditionRows> => {
  const text = await readFile(path.join(dir, file), 'utf8').catch(() => '');

  if (text === '') {
    return { available: false, broken: false, rows: [], skipped: 0, printed: false };
  }

  try {
    return { available: true, broken: false, ...parseEditionCsv(text) };
  } catch (error) {
    console.error(`[music-party] Deck file ${file} cannot be read:`, error instanceof Error ? error.message : error);

    return { available: false, broken: true, rows: [], skipped: 0, printed: false };
  }
};

/**
 * Reads a saved pick: the code used to be the file name up to the first `-`, so an unknown code is taken as that start
 * and becomes the code of the first edition whose file name starts with it.
 */
export const savedCodes = (saved: readonly EditionCode[], editions: readonly { code: EditionCode }[]): EditionCode[] =>
  saved.map(
    (code) =>
      (editions.some((edition) => edition.code === code)
        ? code
        : editions.find((edition) => edition.code.startsWith(`${code}-`))?.code) ?? code,
  );

/** The code is the file name without `.csv`. */
export const loadEditions = async (dir: string): Promise<{ folderFound: boolean; editions: LoadedEdition[] }> => {
  const files = await readdir(dir).catch(() => undefined);
  const csvFiles = (files ?? []).filter((name) => name.endsWith('.csv')).sort();
  const loaded = await Promise.all(
    csvFiles.map(async (file) => {
      const base = file.slice(0, -'.csv'.length);
      const [info, rows] = await Promise.all([readInfo(dir, `${base}.json`), readRows(dir, file)]);
      const edition: LoadedEdition = {
        code: base,
        name: info.name ?? base,
        color: info.color ?? DEFAULT_COLOR,
        icon: info.icon ?? DEFAULT_ICON,
        ...rows,
      };

      return { order: info.order ?? LAST, edition };
    }),
  );
  const editions = loaded.sort((a, b) => a.order - b.order).map(({ edition }) => edition);

  return { folderFound: files !== undefined, editions };
};
