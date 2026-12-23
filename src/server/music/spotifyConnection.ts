import { constants } from 'http2';
import { z } from 'zod';

import { KvDocument, type Kv } from '../core';
import { MusicError, type MusicBackend } from './musicPlayer';
import { requiredAnswerOf } from './spotifyAnswer';

const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SCOPES = 'user-read-playback-state user-modify-playback-state';
const REFRESH_MARGIN_MS = 60_000;
const REQUEST_TIMEOUT_MS = 8_000;

const authSchema = z.object({ refreshToken: z.string(), accessToken: z.string(), expiresAt: z.number() }).nullable();
type Auth = z.infer<typeof authSchema>;

const tokenAnswerSchema = z.object({
  access_token: z.string(),
  refresh_token: z.string().optional(),
  expires_in: z.number(),
});

export type SpotifyConnectionOptions = {
  store: Kv;
  clientId: string;
  clientSecret: string;
  fetchFn?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
};

type SpotifyConnection = Pick<MusicBackend, 'connected' | 'loginUrl' | 'completeLogin'> & {
  /**
   * Sends `body` as JSON, with the host's token. Gives the answer of every status, also an error one: a 401 only
   * after one more try with a new token. Throws `MusicError`: 'not-connected' before the login, 'token-invalid' when
   * Spotify refuses the refresh, 'failed' when Spotify does not answer.
   */
  request: (method: string, url: string, body?: unknown) => Promise<Response>;
};

/** The login of the host to Spotify. It keeps the token to itself: a caller only sends requests. */
export const createSpotifyConnection = ({
  store,
  clientId,
  clientSecret,
  fetchFn = fetch,
  now = Date.now,
  timeoutMs = REQUEST_TIMEOUT_MS,
}: SpotifyConnectionOptions): SpotifyConnection => {
  const auth = new KvDocument<Auth>(store, 'spotify-auth', authSchema, () => null);
  let refreshing: Promise<string> | undefined;

  const safeFetch = async (url: Parameters<typeof fetch>[0], init: RequestInit = {}): Promise<Response> =>
    fetchFn(url, { ...init, signal: AbortSignal.timeout(timeoutMs) }).catch(() => {
      throw new MusicError('failed');
    });

  const requestToken = async (params: Record<string, string>): Promise<z.infer<typeof tokenAnswerSchema>> => {
    const res = await safeFetch(TOKEN_URL, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(params).toString(),
    });

    if (res.status === constants.HTTP_STATUS_BAD_REQUEST || res.status === constants.HTTP_STATUS_UNAUTHORIZED) {
      throw new MusicError('token-invalid');
    }

    if (!res.ok) {
      throw new MusicError('failed');
    }

    return requiredAnswerOf(res, tokenAnswerSchema);
  };

  const saveToken = async (answer: z.infer<typeof tokenAnswerSchema>, oldRefreshToken?: string): Promise<string> => {
    const refreshToken = answer.refresh_token ?? oldRefreshToken;

    if (!refreshToken) {
      throw new MusicError('failed');
    }

    await auth.set({ refreshToken, accessToken: answer.access_token, expiresAt: now() + answer.expires_in * 1000 });

    return answer.access_token;
  };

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

  const request = async (method: string, url: string, body?: unknown): Promise<Response> => {
    const send = async (token: string): Promise<Response> =>
      safeFetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    const res = await send(await accessToken());

    return res.status === constants.HTTP_STATUS_UNAUTHORIZED ? send(await accessToken(true)) : res;
  };

  return {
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
    request,
  };
};
