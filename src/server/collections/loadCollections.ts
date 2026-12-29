import { readdir, readFile } from 'fs/promises';
import path from 'path';
import { z } from 'zod';

import type { CollectionCode, CollectionInfo } from '../../shared/collections';
import { parseCollectionRows, type SongFilesOption } from './parseCsv';
import {
  findDisputedSongs,
  findUnevenSongs,
  mergeRepeats,
  withSongSources,
  withSongYears,
  type CollectionFileRow,
} from './songYear';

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

type FileRows = Pick<LoadedCollection, 'available' | 'broken' | 'skipped'> & {
  fileRows: CollectionFileRow[];
  skippedConfirmed: string[];
};

const readRows = async (dir: string, file: string, options: SongFilesOption): Promise<FileRows> => {
  const text = await readFile(path.join(dir, file), 'utf8').catch(() => '');

  if (text === '') {
    return { available: false, broken: false, fileRows: [], skipped: 0, skippedConfirmed: [] };
  }

  try {
    const { rows: fileRows, ...counts } = parseCollectionRows(text, options);

    return { available: true, broken: false, fileRows, ...counts };
  } catch (error) {
    console.error(
      `[music-party] Collection file ${file} cannot be read:`,
      error instanceof Error ? error.message : error,
    );

    return { available: false, broken: true, fileRows: [], skipped: 0, skippedConfirmed: [] };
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

/**
 * Every row has the one year of its song, with its status and Proposed year: the strongest in all files, whatever
 * Collections are picked. It also has the sources of its song from all files.
 * `unevenSongs` holds the ids of the songs whose rows in the files have different years, statuses or Proposed
 * years.
 * `skippedConfirmed` holds the songs with a `confirmed` row that the game cannot read: the Year check must not write them.
 * `disputedSongs` holds the songs with `confirmed` rows of different years. They are not in `unevenSongs`.
 */
export const loadCollections = async (
  dir: string,
  options: SongFilesOption = {},
): Promise<{
  folderFound: boolean;
  collections: LoadedCollection[];
  unevenSongs: string[];
  skippedConfirmed: string[];
  disputedSongs: string[];
}> => {
  const files = await readdir(dir).catch(() => undefined);
  const csvFiles = (files ?? []).filter((name) => name.endsWith('.csv')).sort();
  const loaded = await Promise.all(
    csvFiles.map(async (file) => {
      const base = file.slice(0, -'.csv'.length);
      const [info, { fileRows, skippedConfirmed, ...state }] = await Promise.all([
        readInfo(dir, `${base}.json`),
        readRows(dir, file, options),
      ]);
      const collection: LoadedCollection = {
        code: base,
        name: info.name ?? base,
        color: info.color ?? DEFAULT_COLOR,
        icon: info.icon ?? DEFAULT_ICON,
        ...state,
        rows: mergeRepeats(fileRows),
      };

      return { order: info.order ?? ORDER_WHEN_MISSING, collection, fileRows, skippedConfirmed };
    }),
  );
  const collections = withSongSources(
    withSongYears(loaded.sort((a, b) => a.order - b.order).map(({ collection }) => collection)),
  );
  const skippedConfirmed = loaded.flatMap((file) => file.skippedConfirmed);
  const allRows = loaded.flatMap(({ fileRows }) => fileRows);

  return {
    folderFound: files !== undefined,
    collections,
    unevenSongs: [...findUnevenSongs(allRows, skippedConfirmed).keys()],
    skippedConfirmed,
    disputedSongs: findDisputedSongs(allRows),
  };
};
