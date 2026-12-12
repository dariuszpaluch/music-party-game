// Original-year types that both the server and the host screen read. Phones never get any of this.

/** Why a year is marked unsure. */
export const UNSURE_REASONS = [
  'no-match',
  'later-than-csv',
  'candidates-disagree',
  'single-hit-far',
  'no-clear-earliest',
] as const;
export type UnsureReason = (typeof UNSURE_REASONS)[number];

/** `ok`: MusicBrainz is clear; `unsure`: needs a look; `fixed`: the host set it by hand and it is never looked up again. */
export type YearStatus = 'ok' | 'unsure' | 'fixed';

/** What is known about the year of one track. `year` is the one the deck uses. */
export type YearEntry = { csvYear: number; mbYear?: number; year: number; status: YearStatus; reason?: UnsureReason };

/** Year entries by Spotify track id. */
export type YearsMap = Record<string, YearEntry>;

/** The song the check is looking up right now. */
export type YearsCurrent = { trackId: string; title: string; artist: string };

/**
 * Progress of the MusicBrainz check. `done` and `total` count tracks without a printed year (a hand-fixed one counts
 * as done), over all runs; `unsure` counts the unsure ones among them. `current` is the song being looked up, `queued`
 * the track ids waiting after it. `stopped`: the last run ended on an error.
 */
export type YearsJobStatus = {
  running: boolean;
  done: number;
  total: number;
  unsure: number;
  stopped: boolean;
  current: YearsCurrent | null;
  queued: string[];
};

/** Answer of `GET /api/host/years`, `POST /api/host/years/check`, `POST /api/host/years/stop` and `POST /api/host/years/:trackId`. */
export type YearsStatus = { job: YearsJobStatus };

/** Range the host can type as a fixed year. */
export const FIXED_YEAR_MIN = 1900;
export const FIXED_YEAR_MAX = 2100;
