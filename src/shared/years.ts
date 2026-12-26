export type YearsCurrent = { spotifyId: string; title: string; artist: string };

/** Who the Year check asks for the Original year. */
export type YearProvider = 'musicBrainz' | 'ai';

/** `on` says that the server has the API key, not that the key works: only a question to AI shows that. */
export type YearAiState = 'on' | 'no-api-key' | 'no-host-key';

/**
 * `look-up-failed`: an unexpected error in the look-up; a MusicBrainz that gives no answer is asked again instead.
 * `ai-failed`: AI gave no real answer. `ai-limit-reached`: the run asked AI
 * as often as it may. `year-not-written`: any write error that is not a read-only folder. The server log has the error.
 */
export type YearCheckStop =
  | 'look-up-failed'
  | 'ai-failed'
  | 'ai-limit-reached'
  | 'collections-read-only'
  | 'year-not-written';

/**
 * `total` counts the songs with a year in the files, also those with a year that the host confirmed. `done` counts those
 * with a year status, `unsure` the Unsure years among them. `left` counts the
 * songs that a check of all songs still has to take, also a song whose rows differ, and with an AI key an Unsure year
 * that AI did not see. `stopped`: the reason that ended the last run early. `run` counts only the
 * songs of the current run, or of the last one: `done` the finished ones, `left` the queue and the song in progress.
 * `provider`: the Year provider that the run asks now, or asks first. `null`: no check runs, or the run has no song to look up.
 * `isRetrying`: MusicBrainz is busy or gives no answer, and the check asks it again.
 */
export type YearCheckStatus = {
  running: boolean;
  done: number;
  total: number;
  left: number;
  unsure: number;
  stopped: YearCheckStop | null;
  current: YearsCurrent | null;
  provider: YearProvider | null;
  isRetrying: boolean;
  queued: string[];
  run: { done: number; left: number };
};

export type YearsStatus = { job: YearCheckStatus; ai: YearAiState };

/** The answer of AI to the question for the Original year. `unknown`: AI gave no year. */
export type AiAnswer = number | 'unknown';

export const CONFIRMED_YEAR_MIN = 1900;
export const CONFIRMED_YEAR_MAX = 2100;
