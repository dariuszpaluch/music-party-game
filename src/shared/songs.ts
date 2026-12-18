import type { EditionCode } from './decks';
import type { UnsureReason } from './years';

export const SONG_SOURCES = ['card', 'spotify', 'musicbrainz', 'manual'] as const;
export type SongSource = (typeof SONG_SOURCES)[number];

export const SONG_TABS = ['all', 'on', 'off', 'unsure'] as const;
export type SongTab = (typeof SONG_TABS)[number];

export const MAX_SONG_TEXT = 200;

export const SONGS_PAGE_SIZE = 50;

/** `picked` (the picked editions), `all`, or one edition code. */
export type SongDeckFilter = string;

/**
 * `year` is the one a game would use. A `spotify` year is either not checked yet (`unsure` false) or checked and
 * doubted by MusicBrainz (`unsure` true). A `musicbrainz` year is checked and clear.
 */
export type SongRow = {
  trackId: string;
  title: string;
  artist: string;
  year: number;
  source: SongSource;
  unsure: boolean;
  /** From the first deck that holds the song. */
  csvYear: number;
  mbYear?: number;
  reason?: UnsureReason;
  /** The year is unsure and MusicBrainz has another year: a save needs that year or the "Potwierdź dane" box. */
  conflict: boolean;
  editions: EditionCode[];
  enabled: boolean;
};

/**
 * `total`: rows that match the search and the tab. `scope`: songs of the deck filter. `disabled` and `unsure` count the
 * songs of `scope`.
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

/** A printed-card or hand-fixed year is not a result of the check. */
export const isChecked = ({ source, unsure }: Pick<SongRow, 'source' | 'unsure'>): boolean =>
  source === 'musicbrainz' || unsure;
