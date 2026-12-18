export const UNSURE_REASONS = [
  'no-match',
  'later-than-csv',
  'candidates-disagree',
  'single-hit-far',
  'no-clear-earliest',
  'lookup-failed',
] as const;
export type UnsureReason = (typeof UNSURE_REASONS)[number];

/** `fixed`: the host set the year by hand and it is never looked up again. */
export type YearStatus = 'ok' | 'unsure' | 'fixed';

/** `year` is the one the deck uses. No `csvYear`: the collection file has no year, so the game used the Spotify year (`deckLoader.ts`). */
export type YearEntry = { csvYear?: number; mbYear?: number; year: number; status: YearStatus; reason?: UnsureReason };

export type YearsMap = Record<string, YearEntry>;

export type YearsCurrent = { trackId: string; title: string; artist: string };

/**
 * `done` and `total` count tracks without a printed year (a hand-fixed one counts as done), over all runs. `unsure`
 * counts the unsure ones among them. `stopped`: the last run ended on an error.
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

export type YearsStatus = { job: YearsJobStatus };

export const FIXED_YEAR_MIN = 1900;
export const FIXED_YEAR_MAX = 2100;
