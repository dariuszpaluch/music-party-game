import { parseFile, selectCover } from 'music-metadata';

import type { ReadCover, ReadTags } from './songFiles';

const MAX_READ_MS = 5_000;

/** Reads the real file. Jest cannot load the library, so a test passes its own `ReadTags`. */
export const readTags: ReadTags = async (filePath) => {
  const { common, format, quality } = await parseFile(filePath, {
    skipCovers: true,
    // By default the library cuts an ID3v2.3 artist at each "/", also when it is a part of the name.
    id3v23Separator: '',
    signal: AbortSignal.timeout(MAX_READ_MS),
  });
  const hasNoTags = format.tagTypes.length === 0;
  const isDamaged = format.codec === undefined || quality.warnings.length > 0;

  if (hasNoTags && isDamaged) {
    throw new Error(quality.warnings[0]?.message ?? 'not a music file');
  }

  const { title, artist, artists = [], year } = common;

  return { title, artist: artists.length > 1 ? artists.join(', ') : artist, year };
};

/** The front cover, else the first picture. A read of its own: the Deck needs the tags of many files, but one cover at a time. */
export const readCover: ReadCover = async (filePath) => {
  const { common } = await parseFile(filePath, { signal: AbortSignal.timeout(MAX_READ_MS) });

  return selectCover(common.picture)?.data ?? null;
};
