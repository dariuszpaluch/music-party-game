// The cover of a revealed song from Spotify oEmbed: no token needed, asked only after the reveal.
import { z } from 'zod';

const OEMBED_URL = 'https://open.spotify.com/oembed';
/** Hosts Spotify serves covers from (oEmbed gives image-cdn-*.spotifycdn.com). The page's CSP allows only these. */
export const COVER_SOURCES = ['https://i.scdn.co', 'https://*.spotifycdn.com'];

/**
 * Whether a cover URL is on one of the allowed hosts, so the page may show it.
 * @param url - `thumbnail_url` of the answer.
 */
const isAllowedCover = (url: string): boolean => {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname } = new URL(url);
  return protocol === 'https:' && (hostname === 'i.scdn.co' || hostname.endsWith('.spotifycdn.com'));
};
const TIMEOUT_MS = 3_000;
/** Size codes in Spotify album image ids: oEmbed gives the 300 px one, the same image exists at 640 px. */
const COVER_300 = 'ab67616d00001e02';
const COVER_640 = 'ab67616d0000b273';

/**
 * The 640 px version of a 300 px album cover, for a sharp image on a big TV. Any other URL stays as it is.
 * shortcut: the size code in the URL is not a documented Spotify API; if it stops working, drop this and keep 300 px.
 * @param url - `thumbnail_url` of the answer.
 */
const largeCover = (url: string): string => url.replace(`/image/${COVER_300}`, `/image/${COVER_640}`);
const answerSchema = z.object({ thumbnail_url: z.string() });

/**
 * Creates the cover lookup with a cache: each song is asked once.
 * @param fetchFn - `fetch`; tests pass a fake.
 * @returns a function that gives the cover URL of a track, or null (the screen shows the placeholder).
 */
export const createCoverLookup = (fetchFn: typeof fetch = fetch) => {
  const cache = new Map<string, string>();
  return async (trackId: string): Promise<string | null> => {
    const cached = cache.get(trackId);
    if (cached) return cached;
    try {
      const page = `https://open.spotify.com/track/${trackId}`;
      const res = await fetchFn(`${OEMBED_URL}?${new URLSearchParams({ url: page })}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const parsed = answerSchema.safeParse(await res.json());
      if (!parsed.success || !isAllowedCover(parsed.data.thumbnail_url)) return null;
      const cover = largeCover(parsed.data.thumbnail_url);
      cache.set(trackId, cover);
      return cover;
    } catch {
      return null;
    }
  };
};
