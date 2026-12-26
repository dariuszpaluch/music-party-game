import { constants } from 'http2';
import { z } from 'zod';

import { isLoginLost, type SpeakerDevice } from '../../shared/music';
import { MusicError, type MusicBackend } from './musicPlayer';
import { bodyOf, requiredBodyOf } from './spotifyBody';
import { createSpotifyConnection, type SpotifyConnectionOptions } from './spotifyConnection';

const API = 'https://api.spotify.com/v1/me/player';
const TRACKS_API = 'https://api.spotify.com/v1/tracks';
const TRACK_RETRY_PAUSE_MS = 500;
const MAX_RETRY_AFTER_WAIT_MS = 3_000;

const devicesSchema = z.object({
  devices: z.array(
    z.object({ id: z.string(), name: z.string(), is_restricted: z.boolean(), supports_volume: z.boolean() }),
  ),
});

const PROBLEM_OF_STATUS: Record<number, MusicError['code']> = {
  [constants.HTTP_STATUS_UNAUTHORIZED]: 'token-invalid',
  [constants.HTTP_STATUS_FORBIDDEN]: 'speaker-restricted',
  [constants.HTTP_STATUS_NOT_FOUND]: 'speaker-offline',
  [constants.HTTP_STATUS_TOO_MANY_REQUESTS]: 'rate-limited',
};

const playbackSchema = z.object({
  progress_ms: z.number(),
  item: z.object({ duration_ms: z.number() }).nullish(),
});
const playbackDeviceSchema = z.object({
  is_playing: z.boolean(),
  device: z.object({ id: z.string().nullable() }),
});
const SEEK_END_MARGIN_MS = 1000;

const RELEASE_DATE_STARTING_WITH_YEAR = /^[1-9]\d{3}/;
const trackStateSchema = z.object({ is_playable: z.boolean().optional(), duration_ms: z.number().optional() });
const trackDataSchema = z.object({
  name: z.string().min(1),
  artists: z.array(z.object({ name: z.string() })).min(1),
  album: z.object({ release_date: z.string().regex(RELEASE_DATE_STARTING_WITH_YEAR) }),
  is_playable: z.boolean().optional(),
});
const MAYBE_TRACK_PROBLEMS: readonly MusicError['code'][] = ['speaker-offline', 'speaker-restricted'];

const forbiddenSchema = z.object({ error: z.object({ reason: z.string() }) });

const problemOf403 = async (res: Response): Promise<MusicError['code']> => {
  const forbidden = await bodyOf(res, forbiddenSchema);

  return forbidden?.error.reason === 'PREMIUM_REQUIRED' ? 'premium-required' : 'speaker-restricted';
};

type Options = SpotifyConnectionOptions & { sleep?: (ms: number) => Promise<void> };

export const createSpotifyMusic = ({
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ...connectionOptions
}: Options): MusicBackend => {
  const { request, ...login } = createSpotifyConnection(connectionOptions);

  const call = async (method: string, path: string, query: Record<string, string> = {}, body?: unknown) => {
    const search = Object.keys(query).length ? `?${new URLSearchParams(query)}` : '';
    const res = await request(method, `${API}${path}${search}`, body);

    if (res.ok) {
      return res;
    }

    throw new MusicError(
      res.status === constants.HTTP_STATUS_FORBIDDEN
        ? await problemOf403(res)
        : (PROBLEM_OF_STATUS[res.status] ?? 'failed'),
    );
  };

  const requestTrack = (trackUri: string): Promise<Response> =>
    request('GET', `${TRACKS_API}/${encodeURIComponent(trackUri.split(':').at(-1) ?? '')}?market=from_token`);

  const trackOf = async (res: Response): Promise<z.infer<typeof trackStateSchema> | null> =>
    res.ok ? bodyOf(res, trackStateSchema) : null;

  const trackUnavailable = async (trackUri: string): Promise<boolean> => {
    const res = await requestTrack(trackUri);

    return res.status === constants.HTTP_STATUS_NOT_FOUND || (await trackOf(res))?.is_playable === false;
  };

  const requestTrackWithRetry = async (spotifyId: string): Promise<Response> => {
    for (let attempt = 0; ; attempt += 1) {
      const res = await requestTrack(spotifyId).catch((error: unknown) => {
        if (error instanceof MusicError && isLoginLost(error.code)) {
          throw error;
        }

        return null;
      });

      if (
        res &&
        res.status !== constants.HTTP_STATUS_TOO_MANY_REQUESTS &&
        res.status < constants.HTTP_STATUS_INTERNAL_SERVER_ERROR
      ) {
        return res;
      }

      if (attempt) {
        throw new MusicError('failed');
      }

      const retryAfterMs = Number(res?.headers.get('Retry-After')) * 1000;
      await sleep(Math.min(retryAfterMs || TRACK_RETRY_PAUSE_MS, MAX_RETRY_AFTER_WAIT_MS));
    }
  };

  const trackLengthMs = (trackUri: string): Promise<number | null> =>
    requestTrack(trackUri)
      .then(trackOf)
      .then((track) => track?.duration_ms ?? null)
      .catch(() => null);

  return {
    requiresPublicUrl: true,
    ...login,
    track: async (spotifyId) => {
      const res = await requestTrackWithRetry(spotifyId);

      if (res.status === constants.HTTP_STATUS_NOT_FOUND) {
        return null;
      }

      const refusedForOtherReason = !res.ok;

      if (refusedForOtherReason) {
        throw new MusicError('failed');
      }

      const track = await bodyOf(res, trackDataSchema);

      if (!track || track.is_playable === false) {
        return null;
      }

      const { name, artists, album } = track;

      return {
        title: name,
        artist: artists.map((artist) => artist.name).join(', '),
        year: Number(album.release_date.slice(0, 4)),
      };
    },
    player: {
      devices: async (): Promise<SpeakerDevice[]> => {
        const { devices } = await requiredBodyOf(await call('GET', '/devices'), devicesSchema);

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
            throw new MusicError('song-unavailable');
          }

          throw error;
        }

        return trackLengthMs(trackUri);
      },
      setVolume: async (percent, deviceId) => {
        await call('PUT', '/volume', { volume_percent: String(percent), device_id: deviceId });
      },
      seekBy: async (deltaMs, deviceId) => {
        const res = await call('GET', '');

        if (res.status === constants.HTTP_STATUS_NO_CONTENT) {
          throw new MusicError('speaker-offline');
        }

        const { progress_ms, item } = await requiredBodyOf(res, playbackSchema);
        const end = item ? item.duration_ms - SEEK_END_MARGIN_MS : Infinity;
        await call('PUT', '/seek', { position_ms: String(Math.min(progress_ms + deltaMs, end)), device_id: deviceId });
      },
      pause: async (deviceId) => {
        await call('PUT', '/pause', { device_id: deviceId });
      },
      resume: async (deviceId) => {
        await call('PUT', '/play', { device_id: deviceId });
      },
      playback: async () => {
        const res = await call('GET', '');

        if (res.status === constants.HTTP_STATUS_NO_CONTENT) {
          return null;
        }

        const { is_playing, device } = await requiredBodyOf(res, playbackDeviceSchema);

        return { deviceId: device.id, isPlaying: is_playing };
      },
    },
  };
};
