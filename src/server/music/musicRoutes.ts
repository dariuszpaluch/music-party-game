import { randomBytes } from 'crypto';
import express, { type ErrorRequestHandler, type Request, type RequestHandler } from 'express';
import { z } from 'zod';

import { LOGIN_PARAM, VOLUME_MAX, type MusicStatus, type SpeakerChoice } from '../../shared/music';
import { HttpError, parseWith } from '../core';
import { joinUrlOf } from '../host/hostRoutes';
import { MusicError, type MusicBackend } from './musicPlayer';
import type { MusicSettingsDocument } from './musicSettings';
import type { Speaker } from './speaker';

export const TEST_TRACK_URI = 'spotify:track:1O0xeZrBDbq7HPREdmYUYK';
const HTTP_CONFLICT = 409;
const LOGIN_STATE_BYTES = 16;
const LOGIN_STATE_TTL_MS = 10 * 60 * 1000;
const CALLBACK_PATH = 'api/spotify/callback';

const volumeSchema = z.object({ percent: z.number().int().min(0).max(VOLUME_MAX) });
const speakerSchema = z.object({ deviceId: z.string().min(1).max(200) });

type MusicRouteOptions = {
  music: MusicBackend;
  settings: MusicSettingsDocument;
  speaker: Speaker;
  publicUrl?: string;
  /** Default: `publicUrl`. */
  loginOrigin?: string;
  /** True when the speaker plays at the Quiet volume: the change of the Quiet volume is sent to it. Default: never. */
  quietVolumePlays?: () => Promise<boolean>;
  /** Runs after the host picked a speaker. Must not throw. */
  afterSpeakerChoice?: () => Promise<void>;
  /** Plays the speaker test. May throw `MusicError`. */
  playOverBackground: (trackUri: string) => Promise<void>;
  now?: () => number;
};

export const createMusicRoutes = ({
  music,
  settings,
  speaker: chosenSpeaker,
  publicUrl,
  loginOrigin = publicUrl,
  quietVolumePlays = async () => false,
  afterSpeakerChoice = async () => undefined,
  playOverBackground,
  now = Date.now,
}: MusicRouteOptions) => {
  const pendingStates = new Map<string, number>();
  const redirectUriOf = (req: Request): string => new URL(CALLBACK_PATH, joinUrlOf(req, loginOrigin)).href;

  const status = async (): Promise<MusicStatus> => {
    const { speaker, revealVolume, quietVolume } = await settings.get();

    try {
      const devices = await music.player.devices();
      const gone = speaker && !devices.some((d) => d.id === speaker.id);
      const problem = gone ? 'speaker-offline' : null;

      return { connected: true, fake: music.fake, speaker, revealVolume, quietVolume, devices, problem };
    } catch (error) {
      if (!(error instanceof MusicError)) {
        throw error;
      }

      const connected = error.code !== 'not-connected' && error.code !== 'token-invalid';

      return { connected, fake: music.fake, speaker, revealVolume, quietVolume, devices: [], problem: error.code };
    }
  };

  const host = express.Router();
  host.get('/music', async (_req, res) => void res.json(await status()));

  host.post('/music/speaker', async (req, res) => {
    const { deviceId } = parseWith(speakerSchema, req.body);
    const device = (await music.player.devices()).find((d) => d.id === deviceId);

    if (!device) {
      throw new MusicError('speaker-offline');
    }

    const speaker: SpeakerChoice = { id: device.id, name: device.name };
    await settings.update((current) => ({ ...current, speaker }));
    await afterSpeakerChoice();
    res.json(await status());
  });

  const volumeRoute =
    (key: 'revealVolume' | 'quietVolume'): RequestHandler =>
    async (req, res) => {
      const { percent } = parseWith(volumeSchema, req.body);
      const { speaker } = await settings.update((current) => ({ ...current, [key]: percent }));

      if (speaker && (await quietVolumePlays()) === (key === 'quietVolume')) {
        const device = await chosenSpeaker.device();

        if (!device.supportsVolume) {
          throw new MusicError('no-volume');
        }

        await music.player.setVolume(percent, device.id);
      }

      res.json(await status());
    };

  host.post('/music/reveal-volume', volumeRoute('revealVolume'));
  host.post('/music/quiet-volume', volumeRoute('quietVolume'));

  host.post('/music/test', async (_req, res) => {
    await playOverBackground(TEST_TRACK_URI);
    res.status(204).end();
  });

  host.get('/spotify/login', (req, res) => {
    if (music.requiresPublicUrl && !loginOrigin) {
      return void res.redirect(`/admin?${LOGIN_PARAM}=no-public-url`);
    }

    const time = now();
    pendingStates.forEach((expiresAt, state) => expiresAt < time && pendingStates.delete(state));
    const state = randomBytes(LOGIN_STATE_BYTES).toString('base64url');
    pendingStates.set(state, time + LOGIN_STATE_TTL_MS);
    res.redirect(music.loginUrl(state, redirectUriOf(req)));
  });

  const musicErrorsAsConflict: ErrorRequestHandler = (error, _req, _res, next) =>
    next(error instanceof MusicError ? new HttpError(HTTP_CONFLICT, error.code) : error);
  host.use(musicErrorsAsConflict);

  const callback: RequestHandler = async (req, res) => {
    const { state, code } = req.query;
    const expiresAt = typeof state === 'string' ? pendingStates.get(state) : undefined;

    if (typeof state !== 'string' || expiresAt === undefined || expiresAt < now()) {
      throw new HttpError(400, 'bad-state');
    }

    pendingStates.delete(state);

    const hostRefused = typeof code !== 'string';

    if (hostRefused) {
      return void res.redirect('/admin');
    }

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
    speakerPicked: async () => (await settings.get()).speaker !== null,
    revealVolume: async () => (await settings.get()).revealVolume,
    quietVolume: async () => (await settings.get()).quietVolume,
  };
};
