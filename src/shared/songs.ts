// Song list types that both the server and the host screen read. Phones never get any of this.
import type { EditionCode } from './decks';

/** Where the year of a song comes from: the printed card, the Spotify year of the CSV, MusicBrainz or the host's own fix. */
export const SONG_SOURCES = ['card', 'spotify', 'musicbrainz', 'manual'] as const;
export type SongSource = (typeof SONG_SOURCES)[number];

/** The tabs of the list. */
export const SONG_TABS = ['all', 'on', 'off'] as const;
export type SongTab = (typeof SONG_TABS)[number];

/** Rows per page: the list is paged on the server, so all editions stay fast. */
export const SONGS_PAGE_SIZE = 50;

/** The deck filter: the picked editions, all of them, or one edition. */
export type SongDeckFilter = 'picked' | 'all' | EditionCode;

/** One song of the list. `year` is the one a game would use; `unsure` marks a Spotify year the MusicBrainz check doubts. */
export type SongRow = {
  trackId: string;
  title: string;
  artist: string;
  year: number;
  source: SongSource;
  unsure: boolean;
  editions: EditionCode[];
  enabled: boolean;
};

/**
 * Answer of `GET /api/host/songs`. `total`: rows that match the search and the tab; `scope`: songs of the deck filter;
 * `disabled`: how many of those are switched off; `available`: editions that have a file.
 */
export type SongsPage = {
  items: SongRow[];
  page: number;
  pageSize: number;
  total: number;
  scope: number;
  disabled: number;
  picked: EditionCode[];
  available: EditionCode[];
};
