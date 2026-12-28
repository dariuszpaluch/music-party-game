export type YearsCurrent = { spotifyId: string; title: string; artist: string };

/** Who the Year check asks for the Original year. */
export const YEAR_PROVIDERS = ['musicBrainz', 'ai'] as const;
export type YearProvider = (typeof YEAR_PROVIDERS)[number];

/** `on` says that the server has the API key, not that the key works: only a question to AI shows that. */
export type YearAiState = 'on' | 'no-api-key' | 'no-host-key';

/**
 * `look-up-failed`: an unexpected error in the look-up; a MusicBrainz that gives no answer is asked again instead.
 * `ai-failed`: AI gave no real answer. `ai-limit-reached`: the run asked AI
 * as often as it may, and a song still needed AI. These three stop one Year provider, and the other goes on. The next
 * two stop the whole check. `year-not-written`: any write error that is not a read-only folder. The server log has the error.
 */
export type YearCheckStop =
  | 'look-up-failed'
  | 'ai-failed'
  | 'ai-limit-reached'
  | 'collections-read-only'
  | 'year-not-written';

/**
 * What the check does with one Year provider. `retrying`: the provider is busy or gives no answer, and the check asks it
 * again. `current`: the song of the request. null: no request runs, or its song was settled meanwhile.
 */
export type YearProviderWork = { state: 'idle' | 'asking' | 'retrying'; current: YearsCurrent | null };

/**
 * `total` counts the songs with a year in the files, also those with a year that the host confirmed. `done` counts those
 * with a year status, but not those that still wait for MusicBrainz. `unsure` counts all the Unsure years. `left` counts
 * the songs that a check of all songs still has to take, also a song whose rows differ, an Unsure year that waits for
 * MusicBrainz, and with an AI key an Unsure year that AI did not see. `stopped`: the reason that stopped the last run or one of its Year providers.
 * `reachedAiLimit`: how many songs the run may ask AI about, when it did and more songs could use AI. null: nothing to
 * ask the host about.
 * `queued`: the songs that wait for a Year provider. `run` counts only the songs of the current run, or of the last one:
 * `done` the settled, saved and given up ones, `left` the others.
 */
export type YearCheckStatus = {
  running: boolean;
  done: number;
  total: number;
  left: number;
  unsure: number;
  stopped: YearCheckStop | null;
  reachedAiLimit: number | null;
  providers: Record<YearProvider, YearProviderWork>;
  queued: string[];
  run: { done: number; left: number };
};

export type YearsStatus = { job: YearCheckStatus; ai: YearAiState };

/** The answer of AI to the question for the Original year. `unknown`: AI gave no year. */
export type AiAnswer = number | 'unknown';

/** What a file keeps of the answer of MusicBrainz. `pending`: only AI answered, and MusicBrainz did not answer yet. */
export type ProposedMusicBrainz = number | 'pending';

export const CONFIRMED_YEAR_MIN = 1900;
export const CONFIRMED_YEAR_MAX = 2100;
