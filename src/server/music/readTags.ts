import { parseFile } from 'music-metadata';

import type { ReadTags } from './songFiles';

const MAX_READ_MS = 5_000;

/** Reads the real file. Jest cannot load the library, so a test passes its own `ReadTags`. */
export const readTags: ReadTags = async (filePath) => {
  const { common, format, quality } = await parseFile(filePath, {
    skipCovers: true,
    signal: AbortSignal.timeout(MAX_READ_MS),
  });
  const hasNoTags = format.tagTypes.length === 0;
  const isDamaged = format.codec === undefined || quality.warnings.length > 0;

  if (hasNoTags && isDamaged) {
    throw new Error(quality.warnings[0]?.message ?? 'not a music file');
  }

  return { title: common.title, artist: common.artists?.join(', ') ?? common.artist, year: common.year };
};
