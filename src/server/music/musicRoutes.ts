import { HttpError, KvDocument, parseWith, type Kv } from '@home/core';
import { randomBytes } from 'crypto';
import express, { type ErrorRequestHandler, type Request, type RequestHandler } from 'express';
import { z } from 'zod';

import {
  GUESS_VOLUME_DEFAULT,
  LOGIN_PARAM,
  VOLUME_DEFAULT,
  VOLUME_MAX,
  type MusicStatus,
  type SpeakerChoice,
  type SpeakerDevice,
} from '../../shared/music';
import { joinUrlOf } from '../host/hostRoutes';
import { MusicError, type MusicBackend } from './musicPlayer';

/** First row of edition aaae0001: any track plays; the host only checks that the speaker works. */
export const TEST_TRACK_URI = 'spotify:track:1O0xeZrBDbq7HPREdmYUYK';
const HTTP_CONFLICT = 409;
const LOGIN_STATE_BYTES = 16;
const LOGIN_STATE_TTL_MS = 10 * 60 * 1000;
const CALLBACK_PATH = 'api/spotify/callback';

/** The host's choices, saved in the kv key `music`. */
const settingsSchema = z.object({
  speaker: z.object({ id: z.string(), name: z.string() }).nullable(),
  volume: z.number().int().min(0).max(VOLUME_MAX),
  guessVolume: z.number().int().min(0).max(VOLUME_MAX).default(GUESS_VOLUME_DEFAULT),
});
type MusicSettings = z.infer<typeof settingsSchema>;
const volumeSchema = z.object({ percent: z.number().int().min(0).max(VOLUME_MAX) });
const speakerSchema = z.object({ deviceId: z.string().min(1).max(200) });

type MusicRouteOptions = {
  music: MusicBackend;
  store: Kv;
  publicUrl?: string;
  /** Origin of the address Spotify sends the host back to. Default: `publicUrl`. */
  loginOrigin?: string;
  /** Whether the players guess now: then the speaker plays the guess volume, else the volume. Default: never. */
  guessing?: () => Promise<boolean>;
  now?: () => number;
};

/**
 * The host's music API: status, speaker, volume, test and the Spotify login.
 * @param options - Backend, kv store, MUSIC_PARTY_PUBLIC_URL, the origin of the login's redirect address and the clock.
 * @returns `host` (mount under `/api/host`), `callback` (the Spotify redirect) and, for the
 * game, `speaker` (the picked speaker if it can be used now), `speakerPicked`, `volume` and `guessVolume` (the host's
 * settings).
 */
export const createMusicRoutes = ({
  music,
  store,
  publicUrl,
  loginOrigin = publicUrl,
  guessing = async () => false,
  now = Date.now,
}: MusicRouteOptions) => {
  const settings = new KvDocument<MusicSettings>(store, 'music', settingsSchema, () => ({
    speaker: null,
    volume: VOLUME_DEFAULT,
    guessVolume: GUESS_VOLUME_DEFAULT,
  }));
  /** Login states handed out and not used yet, with their expiry. In memory: a restart cancels a login in progress. */
  const pendingStates = new Map<string, number>();
  const redirectUriOf = (req: Request): string => new URL(CALLBACK_PATH, joinUrlOf(req, loginOrigin)).href;

  /** The picked speaker as Spotify lists it now. */
  const usableSpeaker = async (needsVolume: boolean): Promise<SpeakerDevice> => {
    if (!(await music.connected())) throw new MusicError('not-connected');
    const { speaker } = await settings.get();
    if (!speaker) throw new MusicError('no-speaker');
    const device = (await music.player.devices()).find((d) => d.id === speaker.id);
    if (!device) throw new MusicError('speaker-offline');
    if (device.restricted) throw new MusicError('speaker-restricted');
    if (needsVolume && !device.supportsVolume) throw new MusicError('no-volume');
    return device;
  };

  const status = async (): Promise<MusicStatus> => {
    const { speaker, volume, guessVolume } = await settings.get();
    try {
      const devices = await music.player.devices();
      const gone = speaker && !devices.some((d) => d.id === speaker.id);
      const problem = gone ? 'speaker-offline' : null;
      return { connected: true, fake: music.fake, speaker, volume, guessVolume, devices, problem };
    } catch (error) {
      if (!(error instanceof MusicError)) throw error;
      const connected = error.code !== 'not-connected' && error.code !== 'token-invalid';
      return { connected, fake: music.fake, speaker, volume, guessVolume, devices: [], problem: error.code };
    }
  };

  const host = express.Router();
  host.use(express.json());
  host.get('/music', async (_req, res) => void res.json(await status()));

  host.post('/music/speaker', async (req, res) => {
    const { deviceId } = parseWith(speakerSchema, req.body);
    const device = (await music.player.devices()).find((d) => d.id === deviceId);
    if (!device) throw new MusicError('speaker-offline');
    const speaker: SpeakerChoice = { id: device.id, name: device.name };
    await settings.update((current) => ({ ...current, speaker }));
    res.json(await status());
  });

  /**
   * Saves one of the two volumes, and sets it on the speaker when it is the one that plays now.
   * The value is saved first: the slider keeps its place even when the speaker refuses the command.
   */
  const volumeRoute =
    (key: 'volume' | 'guessVolume'): RequestHandler =>
    async (req, res) => {
      const { percent } = parseWith(volumeSchema, req.body);
      const { speaker } = await settings.update((current) => ({ ...current, [key]: percent }));
      if (speaker && (await guessing()) === (key === 'guessVolume')) {
        const device = await usableSpeaker(true);
        await music.player.setVolume(percent, device.id);
      }
      res.json(await status());
    };
  host.post('/music/volume', volumeRoute('volume'));
  host.post('/music/guess-volume', volumeRoute('guessVolume'));

  host.post('/music/test', async (_req, res) => {
    const device = await usableSpeaker(false);
    // The saved volume first (Spotify does not order calls sent together); a speaker without volume just plays
    if (device.supportsVolume) await music.player.setVolume((await settings.get()).volume, device.id);
    await music.player.play(TEST_TRACK_URI, device.id);
    res.status(204).end();
  });

  host.get('/spotify/login', (req, res) => {
    // Behind a proxy `req.protocol` is http, so the guessed redirect address would not match the one in the Spotify app
    if (music.requiresPublicUrl && !loginOrigin) return void res.redirect(`/admin?${LOGIN_PARAM}=no-public-url`);
    const time = now();
    pendingStates.forEach((expiresAt, state) => expiresAt < time && pendingStates.delete(state));
    const state = randomBytes(LOGIN_STATE_BYTES).toString('base64url');
    pendingStates.set(state, time + LOGIN_STATE_TTL_MS);
    res.redirect(music.loginUrl(state, redirectUriOf(req)));
  });

  /** Music problems are the host's to fix: 409 with the code, not a server error. */
  const musicErrors: ErrorRequestHandler = (error, _req, _res, next) =>
    next(error instanceof MusicError ? new HttpError(HTTP_CONFLICT, error.code) : error);
  host.use(musicErrors);

  const callback: RequestHandler = async (req, res) => {
    const { state, code } = req.query;
    const expiresAt = typeof state === 'string' ? pendingStates.get(state) : undefined;
    if (typeof state !== 'string' || expiresAt === undefined || expiresAt < now()) {
      throw new HttpError(400, 'bad-state');
    }
    pendingStates.delete(state);
    // `error=access_denied` (the host said no) comes without a code: back to the screen, still not connected
    if (typeof code !== 'string') return void res.redirect('/admin');
    try {
      await music.completeLogin(code, redirectUriOf(req));
    } catch (error) {
      console.error('[music-party] Spotify login failed:', error instanceof Error ? error.message : error);
      return void res.redirect(`/admin?${LOGIN_PARAM}=failed`);
    }
    res.redirect('/admin');
  };

  return {
    host,
    callback,
    speaker: () => usableSpeaker(false),
    speakerPicked: async () => (await settings.get()).speaker !== null,
    volume: async () => (await settings.get()).volume,
    guessVolume: async () => (await settings.get()).guessVolume,
  };
};
