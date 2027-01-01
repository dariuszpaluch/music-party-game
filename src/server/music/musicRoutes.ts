import { randomBytes } from 'crypto';
import express, { type Request, type RequestHandler, type Response } from 'express';
import { constants } from 'http2';
import { z } from 'zod';

import type { SongSources } from '../../shared/collections';
import type { HostSender } from '../../shared/hostActions';
import { isLoginLost, LOGIN_PARAM, VOLUME_MAX, type MusicStatus } from '../../shared/music';
import { parseWith } from '../core';
import type { GameDocument } from '../game/gameStore';
import { joinUrlOf } from '../host/hostRoutes';
import type { HostActionRoutes } from '../player/hostActionRoutes';
import { playOutsideGame } from './musicOutsideGame';
import { MusicError, type MusicBackend } from './musicPlayer';
import type { MusicSettingsDocument } from './musicSettings';
import type { Speaker, VolumeName } from './speaker';

export const TEST_SONG: SongSources = { spotifyId: '1O0xeZrBDbq7HPREdmYUYK' };
const LOGIN_STATE_BYTES = 16;
const LOGIN_STATE_TTL_MS = 10 * 60 * 1000;
const CALLBACK_PATH = 'api/spotify/callback';
const LOGIN_FAILED_URL = `/admin?${LOGIN_PARAM}=failed`;

const volumeSchema = z.object({ percent: z.number().int().min(0).max(VOLUME_MAX) });
const speakerSchema = z.object({ deviceId: z.string().min(1).max(200) });

type MusicRouteOptions = {
  hostActions: HostActionRoutes;
  /** Null: the server has no Spotify keys. */
  music: MusicBackend | null;
  settings: MusicSettingsDocument;
  /** What the picked Collections can play from. */
  pickedSources: () => Promise<Pick<MusicStatus, 'canPlaySongFiles' | 'isSpotifyNeeded'>>;
  speaker: Speaker;
  game: Pick<GameDocument, 'get'>;
  publicUrl?: string;
  /** Default: `publicUrl`. */
  loginOrigin?: string;
  /** Runs after the save of a picked Speaker, before the answer. A `MusicError` of it is the answer. */
  afterSpeakerChoice: () => Promise<void>;
  /** Runs after each finished login. The host goes back to the TV without waiting for it. */
  afterLogin: () => Promise<void>;
  now?: () => number;
};

export const createMusicRoutes = ({
  hostActions,
  music,
  settings,
  pickedSources,
  speaker,
  game,
  publicUrl,
  loginOrigin = publicUrl,
  afterSpeakerChoice,
  afterLogin,
  now = Date.now,
}: MusicRouteOptions) => {
  const pendingStates = new Map<string, number>();
  const redirectUriOf = (req: Request): string => new URL(CALLBACK_PATH, joinUrlOf(req, loginOrigin)).href;

  const status = async (): Promise<MusicStatus> => {
    const { speaker: chosen, revealVolume, quietVolume } = await settings.get();
    const common = { ...(await pickedSources()), speaker: chosen, revealVolume, quietVolume };

    if (!music) {
      return { ...common, connected: false, devices: [], problem: null };
    }

    try {
      const devices = await music.player.devices();
      const gone = chosen && !devices.some(({ id }) => id === chosen.id);
      const problem = gone ? 'speaker-offline' : null;

      return { ...common, connected: true, fake: music.fake, devices, problem };
    } catch (error) {
      if (!(error instanceof MusicError)) {
        throw error;
      }

      return {
        ...common,
        connected: !isLoginLost(error.code),
        fake: music.fake,
        devices: [],
        problem: error.code,
      };
    }
  };

  const sendStatus = async (res: Response, by: HostSender): Promise<void> => {
    const { fake, ...forEveryHost } = await status();
    res.json(by === 'tv' ? { ...forEveryHost, fake } : forEveryHost);
  };

  hostActions.add('readMusic', (_req, res, { by }) => sendStatus(res, by));
  hostActions.add('pickSpeaker', async (req, res, { by, checkSender }) => {
    const { deviceId } = parseWith(speakerSchema, req.body);
    await speaker.choose(deviceId, checkSender);
    await afterSpeakerChoice();
    await sendStatus(res, by);
  });

  const addVolume = (action: 'setRevealVolume' | 'setQuietVolume', name: VolumeName): void =>
    hostActions.add(action, async (req, res, { by, checkSender }) => {
      const { percent } = parseWith(volumeSchema, req.body);
      await speaker.changeVolume(name, percent, checkSender);
      await sendStatus(res, by);
    });

  addVolume('setRevealVolume', 'revealVolume');
  addVolume('setQuietVolume', 'quietVolume');

  const host = express.Router();

  host.post('/music/test', async (_req, res) => {
    await playOutsideGame({ game, speaker }, async () => TEST_SONG);
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  host.get('/spotify/login', (req, res) => {
    if (!music) {
      return void res.redirect(`/admin?${LOGIN_PARAM}=no-keys`);
    }

    if (music.requiresPublicUrl && !loginOrigin) {
      return void res.redirect(`/admin?${LOGIN_PARAM}=no-public-url`);
    }

    const time = now();
    pendingStates.forEach((expiresAt, state) => expiresAt < time && pendingStates.delete(state));
    const state = randomBytes(LOGIN_STATE_BYTES).toString('base64url');
    pendingStates.set(state, time + LOGIN_STATE_TTL_MS);
    res.redirect(music.loginUrl(state, redirectUriOf(req)));
  });

  const callback: RequestHandler = async (req, res) => {
    const { state, code } = req.query;
    const expiresAt = typeof state === 'string' ? pendingStates.get(state) : undefined;

    if (!music || typeof state !== 'string' || expiresAt === undefined || expiresAt < now()) {
      return void res.redirect(LOGIN_FAILED_URL);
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

      return void res.redirect(LOGIN_FAILED_URL);
    }

    afterLogin().catch((error: unknown) => console.error('[music-party] music after the login failed:', error));

    res.redirect('/admin');
  };

  return {
    host,
    callback,
    speakerPicked: async () => (await settings.get()).speaker !== null,
  };
};
