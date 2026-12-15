// Song list types that both the server and the host screen read. Phones never get any of this.
import type { EditionCode } from './decks';
import type { UnsureReason } from './years';

/** Where the year of a song comes from: the printed card, the Spotify year of the CSV, MusicBrainz or the host's own fix. */
export const SONG_SOURCES = ['card', 'spotify', 'musicbrainz', 'manual'] as const;
export type SongSource = (typeof SONG_SOURCES)[number];

/** The tabs of the list. */
export const SONG_TABS = ['all', 'on', 'off', 'unsure'] as const;
export type SongTab = (typeof SONG_TABS)[number];

/** The longest title or artist the host can save (the editor field and the server check). */
export const MAX_SONG_TEXT = 200;

/** Rows per page: the list is paged on the server, so all editions stay fast. */
export const SONGS_PAGE_SIZE = 50;

/** The deck filter: the picked editions (`picked`), all of them (`all`), or one edition code. */
export type SongDeckFilter = string;

/**
 * One song of the list. `year` is the one a game would use. A `spotify` year is either not checked yet (`unsure` false)
 * or checked and doubted by MusicBrainz (`unsure` true); a `musicbrainz` year is checked and clear.
 */
export type SongRow = {
  trackId: string;
  title: string;
  artist: string;
  year: number;
  source: SongSource;
  unsure: boolean;
  /** The year of the CSV (the first deck that holds the song). */
  csvYear: number;
  /** The year MusicBrainz found, if the check did. */
  mbYear?: number;
  /** Why the year is unsure. */
  reason?: UnsureReason;
  /** The year is unsure and MusicBrainz has another year: a save needs that year or the "Potwierdź dane" box. */
  conflict: boolean;
  editions: EditionCode[];
  enabled: boolean;
};

/**
 * Answer of `GET /api/host/songs`. `total`: rows that match the search and the tab; `scope`: songs of the deck filter;
 * `disabled`: how many of those are switched off; `unsure`: how many of those have an unsure year; `available`: editions
 * that have a file.
 */
export type SongsPage = {
  items: SongRow[];
  page: number;
  pageSize: number;
  total: number;
  scope: number;
  disabled: number;
  unsure: number;
  picked: EditionCode[];
  available: { code: EditionCode; name: string }[];
};

/**
 * Whether the MusicBrainz check has a result for the song. A printed-card or hand-fixed year is not a result.
 * @param row - A song of the list.
 */
export const isChecked = ({ source, unsure }: Pick<SongRow, 'source' | 'unsure'>): boolean =>
  source === 'musicbrainz' || unsure;
