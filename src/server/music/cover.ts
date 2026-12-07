// The cover of a revealed song from Spotify oEmbed: no token needed, asked only after the reveal.
import { z } from 'zod';

const OEMBED_URL = 'https://open.spotify.com/oembed';
/** Spotify serves covers from this host; the page's CSP allows only it (see `COVER_ORIGIN` in app.ts). */
export const COVER_ORIGIN = 'https://i.scdn.co';
const TIMEOUT_MS = 3_000;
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
      if (!parsed.success || !parsed.data.thumbnail_url.startsWith(`${COVER_ORIGIN}/`)) return null;
      cache.set(trackId, parsed.data.thumbnail_url);
      return parsed.data.thumbnail_url;
    } catch {
      return null;
    }
  };
};
