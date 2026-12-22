export const UNSURE_REASONS = [
  'no-match',
  'later-than-collection',
  'candidates-disagree',
  'single-hit-far',
  'no-clear-earliest',
] as const;
export type UnsureReason = (typeof UNSURE_REASONS)[number];

/** A Year check result. The server keeps it only in memory. No `originalYear`: MusicBrainz has no clear match. */
export type YearCheckResult = { originalYear?: number; reason?: UnsureReason };

/** An Unsure year: the Original year differs from the year of the collection file. */
export const isUnsureYear = (result: YearCheckResult | undefined, collectionYear: number): boolean =>
  result?.originalYear !== undefined && result.originalYear !== collectionYear;

export type YearsCurrent = { spotifyId: string; title: string; artist: string };

/**
 * `total` counts the songs a Year check can check: those without a Confirmed year. `done` counts those with a
 * result since the server started, `unsure` the Unsure years among them. `stopped`: the last run ended on an error.
 */
export type YearCheckStatus = {
  running: boolean;
  done: number;
  total: number;
  unsure: number;
  stopped: boolean;
  current: YearsCurrent | null;
  queued: string[];
};

export type YearsStatus = { job: YearCheckStatus };

export const CONFIRMED_YEAR_MIN = 1900;
export const CONFIRMED_YEAR_MAX = 2100;
