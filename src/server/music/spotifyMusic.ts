import { z } from 'zod';

import type { SpeakerDevice } from '../../shared/music';
// Secrets stay here: tokens live in the kv store, never in a view.
import { KvDocument, type Kv } from '../core';
import { MusicError, type MusicBackend } from './musicPlayer';

const API = 'https://api.spotify.com/v1/me/player';
const TRACKS_API = 'https://api.spotify.com/v1/tracks';
const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SCOPES = 'user-read-playback-state user-modify-playback-state';
const REFRESH_MARGIN_MS = 60_000;
/** A Spotify that does not answer must not hold the game: the host screen waits for card data. */
const REQUEST_TIMEOUT_MS = 8_000;
/** Pause before the second try of a card data request, and the longest a `Retry-After` can make it wait. */
const RETRY_PAUSE_MS = 500;
const MAX_RETRY_WAIT_MS = 3_000;

const authSchema = z.object({ refreshToken: z.string(), accessToken: z.string(), expiresAt: z.number() }).nullable();
type Auth = z.infer<typeof authSchema>;

const tokenAnswerSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  expires_in: z.number(),
});

const devicesAnswerSchema = z.object({
  devices: z.array(
    z.object({ id: z.string(), name: z.string(), is_restricted: z.boolean(), supports_volume: z.boolean() }),
  ),
});

/** Spotify status code to the problem the host sees. A 403 is refined by its reason, see `problemOf403`. */
const PROBLEM_OF_STATUS: Record<number, MusicError['code']> = {
  401: 'token-invalid',
  403: 'speaker-restricted',
  404: 'speaker-offline',
  429: 'rate-limited',
};

const playbackSchema = z.object({
  progress_ms: z.number(),
  item: z.object({ duration_ms: z.number() }).nullish(),
});
/** A seek never goes to the very end: Spotify would skip to the next track of its own queue. */
const SEEK_END_MARGIN_MS = 1000;

const trackAnswerSchema = z.object({ is_playable: z.boolean().optional(), duration_ms: z.number().optional() });
const trackDataSchema = z.object({
  name: z.string().min(1),
  artists: z.array(z.object({ name: z.string() })).min(1),
  // `1985`, `1985-09` or `1985-09-16`
  album: z.object({ release_date: z.string().regex(/^[1-9]\d{3}/) }),
  is_playable: z.boolean().optional(),
});
/** Spotify answers a play of a track it cannot play with one of these; the device can cause them too. */
const MAYBE_TRACK_PROBLEMS: readonly MusicError['code'][] = ['speaker-offline', 'speaker-restricted'];

const forbiddenSchema = z.object({ error: z.object({ reason: z.string() }) });

/** A 403 for a missing Premium plan is not the speaker's fault; any other 403 is the device refusing commands. */
const problemOf403 = async (res: Response): Promise<MusicError['code']> => {
  const body = forbiddenSchema.safeParse(await res.json().catch(() => undefined));

  return body.success && body.data.error.reason === 'PREMIUM_REQUIRED' ? 'premium-required' : 'speaker-restricted';
};

type Options = {
  store: Kv;
  clientId: string;
  clientSecret: string;
  fetchFn?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

export const createSpotifyMusic = ({
  store,
  clientId,
  clientSecret,
  fetchFn = fetch,
  now = Date.now,
  timeoutMs = REQUEST_TIMEOUT_MS,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: Options): MusicBackend => {
  const auth = new KvDocument<Auth>(store, 'spotify-auth', authSchema, () => null);
  let refreshing: Promise<string> | undefined;

  /** `fetch` that turns "Spotify is unreachable" into a problem the host can read. */
  const safeFetch = async (url: Parameters<typeof fetch>[0], init: RequestInit = {}): Promise<Response> =>
    fetchFn(url, { ...init, signal: AbortSignal.timeout(timeoutMs) }).catch(() => {
      throw new MusicError('failed');
    });

  /** Reads a JSON answer; an answer of the wrong shape is a failed call, not a crash. */
  const parseAnswer = async <T>(res: Response, schema: z.ZodType<T>): Promise<T> => {
    const parsed = schema.safeParse(await res.json().catch(() => undefined));

    if (!parsed.success) {
      throw new MusicError('failed');
    }

    return parsed.data;
  };

  /** Asks the token endpoint. A refused refresh token means the host must log in again. */
  const requestToken = async (params: Record<string, string>): Promise<z.infer<typeof tokenAnswerSchema>> => {
    const res = await safeFetch(TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(params).toString(),
    });

    if (res.status === 400 || res.status === 401) {
      throw new MusicError('token-invalid');
    }

    if (!res.ok) {
      throw new MusicError('failed');
    }

    return parseAnswer(res, tokenAnswerSchema);
  };

  const saveToken = async (answer: z.infer<typeof tokenAnswerSchema>, oldRefreshToken?: string): Promise<string> => {
    const refreshToken = answer.refresh_token ?? oldRefreshToken;

    if (!refreshToken) {
      throw new MusicError('failed');
    }

    await auth.set({ refreshToken, accessToken: answer.access_token, expiresAt: now() + answer.expires_in * 1000 });

    return answer.access_token;
  };

  /** A valid access token. Refreshes when it is about to expire (or `force`), once at a time. */
  const accessToken = async (force = false): Promise<string> => {
    const saved = await auth.get();

    if (!saved) {
      throw new MusicError('not-connected');
    }

    if (!force && saved.expiresAt - now() > REFRESH_MARGIN_MS) {
      return saved.accessToken;
    }

    refreshing ??= requestToken({ grant_type: 'refresh_token', refresh_token: saved.refreshToken })
      .then((answer) => saveToken(answer, saved.refreshToken))
      .finally(() => {
        refreshing = undefined;
      });

    return refreshing;
  };

  /** One Web API request. A 401 refreshes the token and tries once more. Any other answer is returned as it is. */
  const request = async (method: string, url: string, body?: unknown): Promise<Response> => {
    const send = async (token: string): Promise<Response> =>
      safeFetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    const res = await send(await accessToken());

    return res.status === 401 ? send(await accessToken(true)) : res;
  };

  /** One player call; a refused one throws the problem the host sees. */
  const call = async (method: string, path: string, query: Record<string, string> = {}, body?: unknown) => {
    const search = Object.keys(query).length ? `?${new URLSearchParams(query)}` : '';
    const res = await request(method, `${API}${path}${search}`, body);

    if (res.ok) {
      return res;
    }

    throw new MusicError(res.status === 403 ? await problemOf403(res) : (PROBLEM_OF_STATUS[res.status] ?? 'failed'));
  };

  const requestTrack = (trackUri: string): Promise<Response> =>
    request('GET', `${TRACKS_API}/${encodeURIComponent(trackUri.split(':').at(-1) ?? '')}?market=from_token`);

  const trackOf = async (res: Response): Promise<z.infer<typeof trackAnswerSchema> | null> => {
    if (!res.ok) {
      return null;
    }

    const answer = trackAnswerSchema.safeParse(await res.json().catch(() => undefined));

    return answer.success ? answer.data : null;
  };

  /**
   * Whether Spotify says it cannot play the track for this account (unknown id, or not playable in its country).
   * A failed check says nothing about the track, so it counts as playable.
   */
  const trackUnavailable = async (trackUri: string): Promise<boolean> => {
    const res = await requestTrack(trackUri);

    return res.status === 404 || (await trackOf(res))?.is_playable === false;
  };

  /**
   * The answer to a card data request. A 429, a 5xx or a failed request gets one more try (a rate limit would
   * otherwise drop every card as "not playable"); a second failure throws `failed`.
   */
  const trackAnswer = async (trackId: string): Promise<Response> => {
    for (let attempt = 0; ; attempt += 1) {
      const res = await requestTrack(trackId).catch(() => null);

      if (res && res.status !== 429 && res.status < 500) {
        return res;
      }

      if (attempt) {
        throw new MusicError('failed');
      }

      const retryAfterMs = Number(res?.headers.get('Retry-After')) * 1000;
      await sleep(Math.min(retryAfterMs || RETRY_PAUSE_MS, MAX_RETRY_WAIT_MS));
    }
  };

  /** A failed request only hides the length on the TV: it gives null and never throws. */
  const trackLengthMs = (trackUri: string): Promise<number | null> =>
    requestTrack(trackUri)
      .then(trackOf)
      .then((track) => track?.duration_ms ?? null)
      .catch(() => null);

  return {
    requiresPublicUrl: true,
    connected: async () => (await auth.get()) !== null,
    loginUrl: (state, redirectUri) =>
      `${AUTHORIZE_URL}?${new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        scope: SCOPES,
        redirect_uri: redirectUri,
        state,
      })}`,
    completeLogin: async (code, redirectUri) => {
      await saveToken(await requestToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }));
    },
    track: async (trackId) => {
      const res = await trackAnswer(trackId);

      if (res.status === 404) {
        return null;
      }

      // Any other refusal (a 401, a 403) says nothing about the track either
      if (!res.ok) {
        throw new MusicError('failed');
      }

      const parsed = trackDataSchema.safeParse(await res.json().catch(() => undefined));

      if (!parsed.success || parsed.data.is_playable === false) {
        return null;
      }

      const { name, artists, album } = parsed.data;

      return {
        title: name,
        artist: artists.map((artist) => artist.name).join(', '),
        year: Number(album.release_date.slice(0, 4)),
      };
    },
    player: {
      devices: async (): Promise<SpeakerDevice[]> => {
        const { devices } = await parseAnswer(await call('GET', '/devices'), devicesAnswerSchema);

        return devices.map((d) => ({
          id: d.id,
          name: d.name,
          restricted: d.is_restricted,
          supportsVolume: d.supports_volume,
        }));
      },
      play: async (trackUri, deviceId, positionMs = 0) => {
        try {
          await call('PUT', '/play', { device_id: deviceId }, { uris: [trackUri], position_ms: positionMs });
        } catch (error) {
          const maybeTrack = error instanceof MusicError && MAYBE_TRACK_PROBLEMS.includes(error.code);

          if (maybeTrack && (await trackUnavailable(trackUri))) {
            throw new MusicError('track-unavailable');
          }

          throw error;
        }

        return trackLengthMs(trackUri);
      },
      setVolume: async (percent, deviceId) => {
        await call('PUT', '/volume', { volume_percent: String(percent), device_id: deviceId });
      },
      seekBy: async (deltaMs, deviceId) => {
        // Spotify only seeks to an absolute position, so the current one is read first. 204 = nothing plays.
        const res = await call('GET', '');

        if (res.status === 204) {
          throw new MusicError('speaker-offline');
        }

        const { progress_ms, item } = await parseAnswer(res, playbackSchema);
        const end = item ? item.duration_ms - SEEK_END_MARGIN_MS : Infinity;
        await call('PUT', '/seek', { position_ms: String(Math.min(progress_ms + deltaMs, end)), device_id: deviceId });
      },
      pause: async (deviceId) => {
        await call('PUT', '/pause', { device_id: deviceId });
      },
      resume: async (deviceId) => {
        await call('PUT', '/play', { device_id: deviceId });
      },
    },
  };
};
