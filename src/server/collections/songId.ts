import { createHash } from 'crypto';

import type { SongSources } from '../../shared/collections';

const FILE_ID_PREFIX = 'file';
const FILE_ID_HASH_LENGTH = 32;

/** The path of a Song file as the app keeps it: with `/`, also when the text has `\`. Empty for a blank text. */
export const songFilePathOf = (text: string): string => text.trim().replaceAll('\\', '/');

/**
 * The Spotify id, else an id from the path of the Song file, so a moved file is another Song. Undefined without a
 * source.
 */
export const songIdOf = ({ file, spotifyId }: SongSources): string | undefined => {
  if (spotifyId !== undefined || file === undefined) {
    return spotifyId;
  }

  const hash = createHash('sha256').update(songFilePathOf(file).normalize('NFC')).digest('hex');

  return `${FILE_ID_PREFIX}${hash.slice(0, FILE_ID_HASH_LENGTH)}`;
};
