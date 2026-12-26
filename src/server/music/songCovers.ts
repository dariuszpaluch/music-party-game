import { randomUUID } from 'crypto';

import type { SongSources } from '../../shared/collections';
import { FILE_COVER_PATH, isFileCover } from '../../shared/covers';
import type { SongFileCover } from './coverImage';

/** The Reveal shows one. The others are for a screen that still loads the last one. */
const MAX_KEPT = 3;

type SongCoversOptions = {
  fileCover: (file: string) => Promise<SongFileCover | null>;
  /** The address of the cover on Spotify. `clear` forgets the cached addresses. */
  spotifyCover: ((spotifyId: string) => Promise<string | null>) & { clear?: () => void };
};

/** The covers of the Reveal: from the Song file, else from Spotify. The covers from files are only in memory. */
export const createSongCovers = ({ fileCover, spotifyCover }: SongCoversOptions) => {
  const kept = new Map<string, SongFileCover>();
  let clears = 0;

  const keep = (cover: SongFileCover): string => {
    const address = `${FILE_COVER_PATH}${randomUUID()}`;
    kept.set(address, cover);
    [...kept.keys()].slice(0, -MAX_KEPT).forEach((old) => kept.delete(old));

    return address;
  };

  return {
    /**
     * The address of the cover. Null without one, and when `clear` ran before the file answered. Call it only after the
     * Reveal: a cover from a file is public from now on.
     */
    find: async ({ file, spotifyId }: SongSources): Promise<string | null> => {
      const clearsAtStart = clears;
      const cover = file === undefined ? null : await fileCover(file);

      if (clears !== clearsAtStart) {
        return null;
      }

      if (cover) {
        return keep(cover);
      }

      return spotifyId === undefined ? null : spotifyCover(spotifyId);
    },
    /** True for a cover from a file that is no longer in memory, e.g. after a server restart. */
    isGone: (address: string): boolean => isFileCover(address) && !kept.has(address),
    /** Forgets a cover that no screen got. */
    drop: (address: string): void => void kept.delete(address),
    read: (coverId: string): SongFileCover | null => kept.get(`${FILE_COVER_PATH}${coverId}`) ?? null,
    /** Forgets every cover, also the cached addresses of Spotify. */
    clear: (): void => {
      clears += 1;
      kept.clear();
      spotifyCover.clear?.();
    },
  };
};

export type SongCovers = ReturnType<typeof createSongCovers>;
