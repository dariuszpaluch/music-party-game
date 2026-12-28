import type { YearProvider } from '../../shared/years';
import type { PickedCollections } from '../collections/collectionFilter';
import { hasYearStatus, hasOnlyAiAnswer, type CollectionFileRow } from '../collections/songYear';

const CACHE_LIFETIME_MS = 60_000;

/**
 * `waitsFor`: what a check has to do. `both`: ask both Year providers. `musicBrainz` or `ai`: ask only this one, the file
 * has the answer of the other. `saved-answer`: ask nobody, the AI answer in the file confirms the year. null: the song
 * waits for no check, but the host can still choose it for a new one.
 */
export type YearCheckSong = CollectionFileRow & {
  year: number;
  waitsFor: 'both' | YearProvider | 'saved-answer' | null;
};

/** False when the host confirmed the year. */
export const canCheck = ({ yearStatus }: YearCheckSong): boolean => yearStatus !== 'confirmed';

/** `waitingIds`: the songs that wait for a check. `unevenSongs`: the songs whose rows wait for a copy step. */
export type YearCheckSongList = PickedCollections & {
  songs: YearCheckSong[];
  waitingIds: string[];
  unevenSongs: string[];
};

/** The songs of the Year check: every song of the collection files that has a title, an artist and a year. */
export const createYearCheckSongs = ({
  catalog,
  hasAi,
  now,
}: {
  /** Reads the collection files again at each call. */
  catalog: () => Promise<
    PickedCollections & { unevenSongs: string[]; skippedConfirmed: string[]; disputedSongs: string[] }
  >;
  /** False: no song waits for AI. */
  hasAi: boolean;
  /** Milliseconds. */
  now: () => number;
}) => {
  const loggedSongs = new Set<string>();
  let cache: { at: number; list: YearCheckSongList } | undefined;
  let dropCount = 0;

  const findWaitsFor = (row: CollectionFileRow): YearCheckSong['waitsFor'] => {
    if (!hasYearStatus(row)) {
      return 'both';
    }

    if (row.yearStatus !== 'to-confirm') {
      return null;
    }

    if (row.proposedAi === row.year) {
      return 'saved-answer';
    }

    if (hasOnlyAiAnswer(row)) {
      return row.proposedAi === undefined ? 'both' : 'musicBrainz';
    }

    return hasAi && row.proposedAi === undefined ? 'ai' : null;
  };

  const logOnce = (spotifyIds: string[], reason: string): void =>
    spotifyIds
      .filter((spotifyId) => !loggedSongs.has(spotifyId))
      .forEach((spotifyId) => {
        loggedSongs.add(spotifyId);
        console.error(`[music-party] The Year check leaves out the song ${spotifyId}: ${reason}`);
      });

  const readFresh = async (): Promise<YearCheckSongList> => {
    const { collections, picked, unevenSongs, skippedConfirmed, disputedSongs } = await catalog();
    const leftOut = new Set(skippedConfirmed);
    logOnce(skippedConfirmed, 'its `confirmed` row has a year that is not four digits. Correct the year in the CSV.');
    logOnce(disputedSongs, 'its `confirmed` rows have different years. Save the right year in the Song list.');
    const byId = new Map<string, YearCheckSong>();
    collections
      .filter((collection) => collection.available)
      .forEach(({ rows }) =>
        rows.forEach((row) => {
          const { spotifyId, title, artist, year } = row;
          const isLookedUpByGame = !title || !artist || year === undefined;

          if (isLookedUpByGame || leftOut.has(spotifyId) || byId.has(spotifyId)) {
            return;
          }

          byId.set(spotifyId, {
            ...row,
            year,
            waitsFor: findWaitsFor(row),
          });
        }),
      );
    const songs = [...byId.values()];
    const waitingIds = songs.filter(({ waitsFor }) => waitsFor !== null).map(({ spotifyId }) => spotifyId);

    return { collections, picked, songs, waitingIds, unevenSongs };
  };

  const cached = async (): Promise<YearCheckSongList> => {
    if (cache && now() - cache.at < CACHE_LIFETIME_MS) {
      return cache.list;
    }

    const dropCountBeforeRead = dropCount;
    const list = await readFresh();

    if (dropCountBeforeRead !== dropCount) {
      return cached();
    }

    cache = { at: now(), list };

    return list;
  };

  return {
    /** The list of the last 60 seconds, or a new read. */
    cached,
    /** Reads the files, also when the cache has a list. Does not change the cache. */
    readFresh,
    /** Call after each write of a collection file, also a failed one. A `cached` read in progress starts again. */
    dropCache: (): void => {
      cache = undefined;
      dropCount += 1;
    },
  };
};

export type YearCheckSongs = ReturnType<typeof createYearCheckSongs>;
