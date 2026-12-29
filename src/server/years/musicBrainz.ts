import { constants } from 'http2';
import { promisify } from 'util';

import { normalizeTitle, primaryArtistWords } from '../text/normalize';

const API = 'https://musicbrainz.org/ws/2/recording';
const MIN_GAP_MS = 1100;
const FIRST_RETRY_WAIT_MS = 1_000;
// A busy MusicBrainz refuses many requests in a row, and asks for a new one after 1 s.
const SHORT_RETRIES = 3;
const MAX_GROWING_WAIT_MS = 60_000;
const MAX_ASKED_WAIT_MS = 3_600_000;
const SEARCH_LIMIT = 25;
const REQUEST_TIMEOUT_MS = 15_000;

/** `year` is undefined when the hit has no `first-release-date`. */
export type MbRecording = { title: string; artist: string; score: number; year: number | undefined };

/**
 * `retry: false`: a failure throws at once. `onRetry` runs before each wait for a new try. `signal` ends such a wait with
 * an `AbortError`, and lets a request in progress end.
 */
export type MusicBrainzClient = {
  searchRecordings: (title: string, artist: string, options?: SearchOptions) => Promise<MbRecording[]>;
};

type SearchOptions = {
  retry?: boolean;
  onRetry?: (failure: { error: unknown; waitMs: number }) => void;
  signal?: AbortSignal;
};

type RawRecording = {
  title?: string;
  score?: number;
  'first-release-date'?: string;
  'artist-credit'?: { name?: string; joinphrase?: string }[];
};

const PROJECT_URL = 'https://github.com/dariuszpaluch/music-party-game';

export const userAgentOf = (contact: string | undefined): string =>
  `MusicParty/1.0 ( ${contact?.trim() || PROJECT_URL} )`;

const toRecording = (raw: RawRecording): MbRecording => {
  const year = Number(raw['first-release-date']?.slice(0, 4));

  return {
    title: raw.title ?? '',
    artist: (raw['artist-credit'] ?? []).map(({ name = '', joinphrase = '' }) => name + joinphrase).join(''),
    score: raw.score ?? 0,
    year: Number.isInteger(year) && year > 0 ? year : undefined,
  };
};

class RefusedRequest extends Error {
  constructor(res: Response) {
    super(`MusicBrainz answered ${res.status}`);
    this.retryAfterMs = Number(res.headers.get('Retry-After')) * 1000 || 0;
  }

  readonly retryAfterMs: number;
}

const retryWaitOf = (error: unknown, attempt: number): number => {
  const growingMs = FIRST_RETRY_WAIT_MS * 2 ** Math.max(0, attempt - SHORT_RETRIES + 1);
  const askedMs = error instanceof RefusedRequest ? error.retryAfterMs : 0;

  return Math.max(Math.min(growingMs, MAX_GROWING_WAIT_MS), Math.min(askedMs, MAX_ASKED_WAIT_MS));
};

type Options = {
  contact: string | undefined;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
  timeoutMs?: number;
};

/**
 * One request at a time, at least 1.1 s apart. A bad query (empty text, 400) gives no hits. Any other failure (an error
 * status, an answer without a list of recordings, a timeout, no network) is tried again with no limit: the wait grows
 * from 1 s to a minute, or is as long as MusicBrainz asks, up to an hour.
 */
export const createMusicBrainz = ({
  contact,
  fetch: doFetch = fetch,
  sleep = (ms, signal) => promisify(setTimeout)(ms, undefined, { signal, ref: false }),
  now = Date.now,
  timeoutMs = REQUEST_TIMEOUT_MS,
}: Options): MusicBrainzClient => {
  const headers = { 'User-Agent': userAgentOf(contact), Accept: 'application/json' };
  let lastRequest = Number.NEGATIVE_INFINITY;
  let queue: Promise<unknown> = Promise.resolve();

  const requestOnce = async (url: string): Promise<RawRecording[]> => {
    const pauseMs = lastRequest + MIN_GAP_MS - now();

    if (pauseMs > 0) {
      await sleep(pauseMs);
    }

    lastRequest = now();
    const res = await doFetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });

    if (res.status === constants.HTTP_STATUS_BAD_REQUEST) {
      return [];
    }

    if (!res.ok) {
      throw new RefusedRequest(res);
    }

    const body = (await res.json()) as { recordings?: RawRecording[] } | null;

    if (!Array.isArray(body?.recordings)) {
      throw new Error(`MusicBrainz answered ${res.status} with no recordings list`);
    }

    return body.recordings;
  };

  const request = async (url: string, { retry = true, onRetry, signal }: SearchOptions): Promise<RawRecording[]> => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await requestOnce(url);
      } catch (error) {
        if (!retry) {
          throw error;
        }

        const waitMs = retryWaitOf(error, attempt);
        onRetry?.({ error, waitMs });
        await sleep(waitMs, signal);
      }
    }
  };

  return {
    searchRecordings: (title, artist, options = {}) => {
      const [cleanTitle, cleanArtist] = [normalizeTitle(title), primaryArtistWords(artist)];
      const emptyPhraseIsABadQuery = !cleanTitle || !cleanArtist;

      if (emptyPhraseIsABadQuery) {
        return Promise.resolve([]);
      }

      const query = `recording:"${cleanTitle}" AND artist:"${cleanArtist}"`;
      const url = `${API}?${new URLSearchParams({ query, fmt: 'json', limit: String(SEARCH_LIMIT) })}`;
      const result = queue.then(() => request(url, options));
      queue = result.catch(() => undefined);

      return result.then((recordings) => recordings.map(toRecording));
    },
  };
};
