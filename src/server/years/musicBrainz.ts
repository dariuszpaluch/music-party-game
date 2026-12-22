import { normalizeTitle, primaryArtistWords } from '../text/normalize';

const API = 'https://musicbrainz.org/ws/2/recording';
const MIN_GAP_MS = 1100;
const RETRY_WAITS_MS = [5_000, 15_000, 30_000, 60_000, 120_000];
const RETRYABLE = new Set([429, 503]);
const SEARCH_LIMIT = 25;
const REQUEST_TIMEOUT_MS = 15_000;
const HTTP_BAD_REQUEST = 400;

/** `year` is undefined when the hit has no `first-release-date`. */
export type MbRecording = { title: string; artist: string; score: number; year: number | undefined };

/** `retry: false`: a 429 or 503 fails at once. */
export type MusicBrainzClient = {
  searchRecordings: (title: string, artist: string, options?: { retry?: boolean }) => Promise<MbRecording[]>;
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

type Options = {
  contact: string | undefined;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  timeoutMs?: number;
};

/**
 * One request at a time, at least 1.1 s apart. A 429 or 503 waits and retries. A bad query (empty text, 400) gives no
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

  const request = async (url: string, retry: boolean): Promise<RawRecording[]> => {
    for (let attempt = 0; ; attempt += 1) {
      const wait = lastRequest + MIN_GAP_MS - now();

      if (wait > 0) {
        await sleep(wait);
      }

      lastRequest = now();
      const res = await doFetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });

      if (res.status === HTTP_BAD_REQUEST) {
        return [];
      }

      if (res.ok) {
        const body = (await res.json()) as { recordings?: RawRecording[] } | null;

        if (!Array.isArray(body?.recordings)) {
          throw new Error(`MusicBrainz answered ${res.status} with no recordings list`);
        }

        return body.recordings;
      }

      if (!retry || !RETRYABLE.has(res.status) || attempt >= RETRY_WAITS_MS.length) {
        throw new Error(`MusicBrainz answered ${res.status}`);
      }

      await sleep(RETRY_WAITS_MS[attempt]);
      lastRequest = now();
    }
  };

  return {
    searchRecordings: (title, artist, { retry = true } = {}) => {
      const [cleanTitle, cleanArtist] = [normalizeTitle(title), primaryArtistWords(artist)];
      const emptyPhraseIsABadQuery = !cleanTitle || !cleanArtist;

      if (emptyPhraseIsABadQuery) {
        return Promise.resolve([]);
      }

      const query = `recording:"${cleanTitle}" AND artist:"${cleanArtist}"`;
      const url = `${API}?${new URLSearchParams({ query, fmt: 'json', limit: String(SEARCH_LIMIT) })}`;
      const result = queue.then(() => request(url, retry));
      queue = result.catch(() => undefined);

      return result.then((recordings) => recordings.map(toRecording));
    },
  };
};
