import { z } from 'zod';

const OEMBED_URL = 'https://open.spotify.com/oembed';
/** The page's CSP allows only these hosts. */
export const COVER_SOURCES = ['https://i.scdn.co', 'https://*.spotifycdn.com'];

const isAllowedCover = (url: string): boolean => {
  if (!URL.canParse(url)) {
    return false;
  }

  const { protocol, hostname } = new URL(url);

  return protocol === 'https:' && (hostname === 'i.scdn.co' || hostname.endsWith('.spotifycdn.com'));
};

const TIMEOUT_MS = 3_000;
const COVER_300 = 'ab67616d00001e02';
const COVER_640 = 'ab67616d0000b273';

const largeCover = (url: string): string => url.replace(`/image/${COVER_300}`, `/image/${COVER_640}`);
const answerSchema = z.object({ thumbnail_url: z.string() });

/** `clear` drops the cache: Spotify data must not outlive the game. */
export const createCoverLookup = (fetchFn: typeof fetch = fetch) => {
  let cache = new Map<string, string>();

  const lookup = async (spotifyId: string): Promise<string | null> => {
    // A search that ends after `clear` writes to the old map, which nobody reads any more
    const cacheAtStart = cache;
    const cached = cache.get(spotifyId);

    if (cached) {
      return cached;
    }

    try {
      const page = `https://open.spotify.com/track/${spotifyId}`;
      const res = await fetchFn(`${OEMBED_URL}?${new URLSearchParams({ url: page })}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });

      if (!res.ok) {
        return null;
      }

      const parsed = answerSchema.safeParse(await res.json());

      if (!parsed.success || !isAllowedCover(parsed.data.thumbnail_url)) {
        return null;
      }

      const cover = largeCover(parsed.data.thumbnail_url);
      cacheAtStart.set(spotifyId, cover);

      return cover;
    } catch {
      return null;
    }
  };

  return Object.assign(lookup, {
    clear: (): void => {
      cache = new Map();
    },
  });
};
