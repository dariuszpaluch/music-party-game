import type { CollectionCode } from './collections';
import type { UnsureReason } from './years';

export const SONG_SOURCES = ['printed', 'spotify', 'musicbrainz', 'fixed'] as const;
export type SongSource = (typeof SONG_SOURCES)[number];

export const SONG_TABS = ['all', 'on', 'off', 'unsure'] as const;
export type SongTab = (typeof SONG_TABS)[number];

export const MAX_SONG_TEXT = 200;

/** How many rows the Song list loads at a time. */
export const SONGS_PAGE_SIZE = 50;

/** `picked` (the picked collections), `all`, or one collection code. */
export type SongCollectionFilter = string;

/**
 * `year` is the one a game would use. A `spotify` year is either not checked yet (`unsure` false) or checked and
 * doubted by MusicBrainz (`unsure` true). A `musicbrainz` year is checked and clear.
 */
export type SongRow = {
  spotifyId: string;
  title: string;
  artist: string;
  year: number;
  source: SongSource;
  unsure: boolean;
  /** From the first collection that holds the song. */
  collectionYear: number;
  originalYear?: number;
  reason?: UnsureReason;
  /** The year is unsure and MusicBrainz has another year: a save needs that year or the "Potwierdź dane" box. */
  conflict: boolean;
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

/** A printed-card or hand-fixed year is not a result of the check. */
export const isChecked = ({ source, unsure }: Pick<SongRow, 'source' | 'unsure'>): boolean =>
  source === 'musicbrainz' || unsure;
