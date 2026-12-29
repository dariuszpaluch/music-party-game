import type { CollectionCode } from './collections';
import type { AiAnswer, ProposedMusicBrainz } from './years';

/**
 * `csv`: the year of the collection file. `confirmed` and `auto-confirmed`: the same, and the host or the Year check
 * confirmed it. `tags` and `spotify`: the collection file has no year, the year is from the Card in the game, which got
 * it from the tags of the Song file or from Spotify.
 */
export const YEAR_SOURCES = ['csv', 'confirmed', 'auto-confirmed', 'tags', 'spotify'] as const;
export type YearSource = (typeof YEAR_SOURCES)[number];

/** `confirmed`: the songs with a Confirmed year. `unsure`: the ones with an Unsure year. `unchecked`: all others. */
export const SONG_TABS = ['all', 'on', 'off', 'confirmed', 'unchecked', 'unsure'] as const;
export type SongTab = (typeof SONG_TABS)[number];

export const MAX_SONG_TEXT = 200;

/** How many rows the Song list loads at a time. */
export const SONGS_PAGE_SIZE = 50;

/** `picked` (the picked collections), `all`, or one collection code. */
export type SongCollectionFilter = string;

/** `year` is the one a game uses. `unsure`: an Unsure year, it waits for the host. */
export type SongRow = {
  songId: string;
  title: string;
  artist: string;
  year: number;
  /** The year of the file, when the game uses a Proposed year in its place. */
  collectionYear?: number;
  source: YearSource;
  unsure: boolean;
  /** The file has the result of a Year check, and the host did not confirm the year since. */
  isChecked: boolean;
  /** The other year that MusicBrainz gave, or `pending`. Without it, an Unsure year has no match in MusicBrainz. */
  proposedMusicBrainz?: ProposedMusicBrainz;
  /** Without it, AI was not asked. */
  proposedAi?: AiAnswer;
  /** The first one gives the title and the artist. */
  collections: CollectionCode[];
  switchedOn: boolean;
};

/**
 * `total`: rows that match the search and the tab. `tabCounts`: the songs of the Collection filter in each
 * tab, without the search. `toCheck`: the songs of the collection filter that a Year check of the filter would take now, without
 * those that the current run has already.
 */
export type SongsPage = {
  /** The first rows of the sorted list, up to the `limit` of the request. */
  items: SongRow[];
  /** The Spotify ids of all the rows that match the search and the tab, also past the `limit`. */
  matchingIds: string[];
  /** The song that the request names as `edited`, also when the search, the tab or the `limit` leaves it out. */
  edited?: SongRow;
  total: number;
  tabCounts: Record<SongTab, number>;
  toCheck: number;
  picked: CollectionCode[];
  available: { code: CollectionCode; name: string }[];
};
