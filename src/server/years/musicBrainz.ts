import { normalizeTitle, primaryArtistWords } from '../text/normalize';

const API = 'https://musicbrainz.org/ws/2/recording';
/** MusicBrainz allows 1 request per second per client; a little more is safe. */
const MIN_GAP_MS = 1100;
const RETRY_WAITS_MS = [5_000, 15_000, 30_000, 60_000, 120_000];
const RETRYABLE = new Set([429, 503]);
const SEARCH_LIMIT = 25;
/** A request that takes longer is a network error: the job stops and the host can resume it. */
const REQUEST_TIMEOUT_MS = 15_000;
const HTTP_CLIENT_ERROR_MIN = 400;
const HTTP_CLIENT_ERROR_MAX = 499;

/** One search hit: `year` is the year of `first-release-date`, when the hit has one. */
export type MbRecording = { title: string; artist: string; score: number; year: number | undefined };

/** The part of MusicBrainz the app uses. Tests and e2e use a fake. */
export type MusicBrainzClient = { searchRecordings: (title: string, artist: string) => Promise<MbRecording[]> };

type RawRecording = {
  title?: string;
  score?: number;
  'first-release-date'?: string;
  'artist-credit'?: { name?: string; joinphrase?: string }[];
};

/**
 * The User-Agent MusicBrainz asks for: app name and a way to contact. The contact is optional and never in the code.
 * @param contact - Value of `MUSICBRAINZ_CONTACT`.
 * @returns the header value.
 */
export const userAgentOf = (contact: string | undefined): string =>
  `MusicParty/1.0 ( ${contact?.trim() || 'https://github.com/dariuszpaluch/music-party-game'} )`;

/**
 * Converts one raw hit.
 * @param raw - A hit of the search answer.
 * @returns the hit.
 */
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
  /** Value of `MUSICBRAINZ_CONTACT`. */
  contact: string | undefined;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  timeoutMs?: number;
};

/**
 * The real MusicBrainz search. One request at a time, at least 1.1 s apart; a 429 or 503 answer waits and retries.
 * A refused query (empty text, other 4xx) gives no hits; a timeout, a network failure or a 5xx throws.
 * @param options - Contact for the User-Agent; fetch, sleep and clock are injected for tests.
 * @returns the client.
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
  /** Callers queue here, so the gap holds even when two searches are asked at once. */
  let queue: Promise<unknown> = Promise.resolve();

  const request = async (url: string): Promise<RawRecording[]> => {
    for (let attempt = 0; ; attempt += 1) {
      const wait = lastRequest + MIN_GAP_MS - now();
      if (wait > 0) await sleep(wait);
      lastRequest = now();
      const res = await doFetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      // This track's query is refused for good (400, 404, ...): no hits, so it becomes unsure and the job goes on
      if (res.status >= HTTP_CLIENT_ERROR_MIN && res.status <= HTTP_CLIENT_ERROR_MAX && !RETRYABLE.has(res.status)) {
        return [];
      }
      if (res.ok) return ((await res.json()) as { recordings?: RawRecording[] }).recordings ?? [];
      if (!RETRYABLE.has(res.status) || attempt >= RETRY_WAITS_MS.length) {
        throw new Error(`MusicBrainz answered ${res.status}`);
      }
      await sleep(RETRY_WAITS_MS[attempt]);
      lastRequest = now();
    }
  };

  return {
    searchRecordings: (title, artist) => {
      // Cleaned text has no quotes or Lucene operators, so it is safe inside the quoted phrases
      const [cleanTitle, cleanArtist] = [normalizeTitle(title), primaryArtistWords(artist)];
      // An empty phrase is a bad query (400) and would never succeed: no hits
      if (!cleanTitle || !cleanArtist) return Promise.resolve([]);
      const query = `recording:"${cleanTitle}" AND artist:"${cleanArtist}"`;
      const url = `${API}?${new URLSearchParams({ query, fmt: 'json', limit: String(SEARCH_LIMIT) })}`;
      const result = queue.then(() => request(url));
      queue = result.catch(() => undefined);
      return result.then((recordings) => recordings.map(toRecording));
    },
  };
};
