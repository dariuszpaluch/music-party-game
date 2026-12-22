import { readdir, readFile } from 'fs/promises';
import path from 'path';
import { z } from 'zod';

import type { CollectionCode, CollectionInfo } from '../../shared/collections';
import { parseCollectionCsv, type CollectionFileRow } from './parseCsv';
import { withSongYears } from './songYear';

const DEFAULT_COLOR = '#B8B8C8';
const DEFAULT_ICON = 'disc';
const ORDER_WHEN_MISSING = Number.MAX_SAFE_INTEGER;

const infoSchema = z.object({
  name: z.string().trim().min(1).optional(),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
  icon: z.string().min(1).optional(),
  order: z.number().optional(),
});

/** `broken`: the CSV cannot be parsed. It has no rows and is not available. */
export type LoadedCollection = CollectionInfo & {
  available: boolean;
  broken: boolean;
  rows: CollectionFileRow[];
  skipped: number;
};

const readInfo = async (dir: string, file: string): Promise<z.infer<typeof infoSchema>> => {
  const text = await readFile(path.join(dir, file), 'utf8').catch(() => undefined);

  if (text === undefined) {
    return {};
  }

  try {
    return infoSchema.parse(JSON.parse(text));
  } catch (error) {
    console.error(
      `[music-party] Collection description ${file} is not valid:`,
      error instanceof Error ? error.message : error,
    );

    return {};
  }
};

type CollectionRows = Pick<LoadedCollection, 'available' | 'broken' | 'rows' | 'skipped'>;

const readRows = async (dir: string, file: string): Promise<CollectionRows> => {
  const text = await readFile(path.join(dir, file), 'utf8').catch(() => '');

  if (text === '') {
    return { available: false, broken: false, rows: [], skipped: 0 };
  }

  try {
    return { available: true, broken: false, ...parseCollectionCsv(text) };
  } catch (error) {
    console.error(
      `[music-party] Collection file ${file} cannot be read:`,
      error instanceof Error ? error.message : error,
    );

    return { available: false, broken: true, rows: [], skipped: 0 };
  }
};

export const savedCodes = (
  saved: readonly CollectionCode[],
  collections: readonly { code: CollectionCode }[],
): CollectionCode[] =>
  saved.map(
    (code) =>
      (collections.some((collection) => collection.code === code)
        ? code
        : collections.find((collection) => collection.code.startsWith(`${code}-`))?.code) ?? code,
  );

/** Every row has the one year of its song: the strongest year in all files, whatever Collections are picked. */
export const loadCollections = async (
  dir: string,
): Promise<{ folderFound: boolean; collections: LoadedCollection[] }> => {
  const files = await readdir(dir).catch(() => undefined);
  const csvFiles = (files ?? []).filter((name) => name.endsWith('.csv')).sort();
  const loaded = await Promise.all(
    csvFiles.map(async (file) => {
      const base = file.slice(0, -'.csv'.length);
      const [info, rows] = await Promise.all([readInfo(dir, `${base}.json`), readRows(dir, file)]);
      const collection: LoadedCollection = {
        code: base,
        name: info.name ?? base,
        color: info.color ?? DEFAULT_COLOR,
        icon: info.icon ?? DEFAULT_ICON,
        ...rows,
      };

      return { order: info.order ?? ORDER_WHEN_MISSING, collection };
    }),
  );
  const collections = withSongYears(loaded.sort((a, b) => a.order - b.order).map(({ collection }) => collection));

  return { folderFound: files !== undefined, collections };
};
