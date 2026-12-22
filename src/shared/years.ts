export const UNSURE_REASONS = [
  'no-match',
  'later-than-collection',
  'candidates-disagree',
  'single-hit-far',
  'no-clear-earliest',
] as const;
export type UnsureReason = (typeof UNSURE_REASONS)[number];

/** A look-up result of the Year check. The server keeps it only in memory. No `originalYear`: MusicBrainz has no clear match. */
export type YearCheckResult = { originalYear?: number; reason?: UnsureReason };

/** An Unsure year: the Original year differs from the year of the collection file. */
export const isUnsureYear = (result: YearCheckResult | undefined, collectionYear: number): boolean =>
  result?.originalYear !== undefined && result.originalYear !== collectionYear;

export type YearsCurrent = { spotifyId: string; title: string; artist: string };

/** `year-not-written`: any write error that is not a read-only folder. The server log has the error. */
export type YearCheckStop = 'look-up-failed' | 'collections-read-only' | 'year-not-written';

/**
 * `total` counts the songs a Year check can check: those without a year that the host confirmed. `done` counts those
 * with a year status or with a result since the server started, `unsure` the Unsure years among them. `left` counts the
 * songs that a check of all songs still has to take, also a song whose rows differ. `stopped`: the error that ended the
 * last run.
 */
export type YearCheckStatus = {
  running: boolean;
  done: number;
  total: number;
  left: number;
  unsure: number;
  stopped: YearCheckStop | null;
  current: YearsCurrent | null;
  queued: string[];
};

export type YearsStatus = { job: YearCheckStatus };

export const CONFIRMED_YEAR_MIN = 1900;
export const CONFIRMED_YEAR_MAX = 2100;
