import type { CollectionCode } from './collections';
import type { UnsureReason } from './years';

/** `csv`: the year of the collection file. `spotify`: the file has no year, the year is from the Card in the game. */
export const SONG_SOURCES = ['printed', 'csv', 'fixed', 'spotify'] as const;
export type SongSource = (typeof SONG_SOURCES)[number];

export const SONG_TABS = ['all', 'on', 'off', 'unsure'] as const;
export type SongTab = (typeof SONG_TABS)[number];

export const MAX_SONG_TEXT = 200;

/** How many rows the Song list loads at a time. */
export const SONGS_PAGE_SIZE = 50;

/** `picked` (the picked collections), `all`, or one collection code. */
export type SongCollectionFilter = string;

/** `year` is the one a game uses. `unsure`: an Unsure year, it waits for the host. */
export type SongRow = {
  spotifyId: string;
  title: string;
  artist: string;
  year: number;
  source: SongSource;
  unsure: boolean;
  /** A Year check has a result for the song since the server started. */
  isChecked: boolean;
  originalYear?: number;
  reason?: UnsureReason;
  collections: CollectionCode[];
  switchedOn: boolean;
};

/**
 * `total`: rows that match the search and the tab. `scope`: songs of the collection filter. `switchedOff` and `unsure` count the
 * songs of `scope`.
 */
export type SongsPage = {
  /** The first rows of the sorted list, up to the `limit` of the request. */
  items: SongRow[];
  total: number;
  scope: number;
  switchedOff: number;
  unsure: number;
  picked: CollectionCode[];
  available: { code: CollectionCode; name: string }[];
};
