import { constants } from 'http2';

import { normalizeTitle, primaryArtistWords } from '../text/normalize';

const API = 'https://musicbrainz.org/ws/2/recording';
const MIN_GAP_MS = 1100;
// A busy MusicBrainz refuses many requests in a row, and asks for a new one after 1 s.
const FIRST_RETRY_WAITS_MS = [1_000, 1_000, 1_000, 2_000, 4_000, 8_000];
const NEXT_RETRY_WAIT_MS = 10_000;
const MAX_RETRY_AFTER_MS = 60_000;
const MAX_RETRIES = 20;
const RETRYABLE = new Set([constants.HTTP_STATUS_TOO_MANY_REQUESTS, constants.HTTP_STATUS_SERVICE_UNAVAILABLE]);
const SEARCH_LIMIT = 25;
const REQUEST_TIMEOUT_MS = 15_000;

/** `year` is undefined when the hit has no `first-release-date`. */
export type MbRecording = { title: string; artist: string; score: number; year: number | undefined };

/** `retry: false`: a 429 or 503 fails at once. `onRetry` runs before each wait for a new try. */
export type MusicBrainzClient = {
  searchRecordings: (title: string, artist: string, options?: SearchOptions) => Promise<MbRecording[]>;
};

type SearchOptions = { retry?: boolean; onRetry?: () => void };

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

const retryWaitOf = (res: Response, attempt: number): number => {
  const askedMs = Number(res.headers.get('Retry-After')) * 1000 || 0;

  return Math.max(FIRST_RETRY_WAITS_MS[attempt] ?? NEXT_RETRY_WAIT_MS, Math.min(askedMs, MAX_RETRY_AFTER_MS));
};

type Options = {
  contact: string | undefined;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  timeoutMs?: number;
};

/**
 * One request at a time, at least 1.1 s apart. A 429 or 503 waits as long as
 * MusicBrainz asks (at most a minute), and retries 20 times. A bad query (empty text, 400) gives no
 * hits. Any other error status, an answer without a list of recordings, a timeout or a network failure throws.
 */
export const createMusicBrainz = ({
  contact,
  fetch: doFetch = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = Date.now,
  timeoutMs = REQUEST_TIMEOUT_MS,
}: Options): MusicBrainzClient => {
  const headers = { 'User-Agent': userAgentOf(contact), Accept: 'application/json' };
  let lastRequest = Number.NEGATIVE_INFINITY;
  let queue: Promise<unknown> = Promise.resolve();

  const request = async (url: string, { retry = true, onRetry }: SearchOptions): Promise<RawRecording[]> => {
    for (let attempt = 0; ; attempt += 1) {
      const wait = lastRequest + MIN_GAP_MS - now();

      if (wait > 0) {
        await sleep(wait);
      }

      lastRequest = now();
      const res = await doFetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });

      if (res.status === constants.HTTP_STATUS_BAD_REQUEST) {
        return [];
      }

      if (res.ok) {
        const body = (await res.json()) as { recordings?: RawRecording[] } | null;

        if (!Array.isArray(body?.recordings)) {
          throw new Error(`MusicBrainz answered ${res.status} with no recordings list`);
        }

        return body.recordings;
      }

      if (!retry || !RETRYABLE.has(res.status) || attempt >= MAX_RETRIES) {
        throw new Error(`MusicBrainz answered ${res.status}`);
      }

      onRetry?.();
      await sleep(retryWaitOf(res, attempt));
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
