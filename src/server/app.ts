import express, { type ErrorRequestHandler, type Express } from 'express';
import { constants } from 'http2';
import path from 'path';

import { requestLog } from './actionLog';
import { createCollections } from './collections/collectionRoutes';
import { writeConfirmedYear } from './collections/confirmedYear';
import { buildVersion, createAppServer, HttpError, jsonErrorHandler, pwaManifest, type Kv } from './core';
import { createGameRoutes } from './game/gameRoutes';
import { createGameRuntime, type GameRuntimeOptions } from './game/gameRuntime';
import { findPlayerByKey } from './game/lobby';
import { Refusal } from './game/refusal';
import { createHostRoutes } from './host/hostRoutes';
import { COVER_SOURCES } from './music/cover';
import { createFakeMusic } from './music/fakeMusic';
import { MusicError } from './music/musicPlayer';
import { createMusicRoutes } from './music/musicRoutes';
import { createMusicSettings } from './music/musicSettings';
import { createHostActionRoutes } from './player/hostActionRoutes';
import { createPlayerRoutes } from './player/playerRoutes';
import { createHostKeyRoutes, hostKeyHeld, requireHostKey } from './security/hostKey';
import { requestGuards } from './security/requestGuards';
import { createSongEdits } from './songs/songEdits';
import { createSongRoutes } from './songs/songRoutes';
import { createSwitchedOffSongs } from './songs/switchedOffSongs';
import { readBuiltAssets, type PageAssets } from './web/pageAssets';
import { createFakeMusicBrainz } from './years/fakeMusicBrainz';
import { moveFixedYears } from './years/moveFixedYears';
import type { MusicBrainzClient } from './years/musicBrainz';
import { createYearCheck, type YearAi } from './years/yearCheck';
import { createYearCheckSongs } from './years/yearCheckSongs';
import { createYearRoutes } from './years/yearRoutes';

export const NAME = 'music-party';

const baseManifest = pwaManifest({
  name: 'Music Party',
  description: 'Muzyczna gra imprezowa: telewizor pokazuje planszę, gracze grają na telefonach',
  backgroundColor: '#0E0F1A',
});
const manifest = {
  ...baseManifest,
  icons: [
    ...(baseManifest.icons as object[]),
    { src: '/public/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

export type AppOptions = Partial<
  Pick<GameRuntimeOptions, 'log' | 'music' | 'covers' | 'stealMs' | 'clockMs' | 'awayAfterMs' | 'onClockTimer'>
> & {
  store: Kv;
  rootDir: string;
  /** Origin the phones open (`MUSIC_PARTY_PUBLIC_URL`). Default: the origin of the TV's request. */
  publicUrl?: string;
  /** Origin Spotify sends the host back to after the login (`MUSIC_PARTY_LOGIN_URL`). Default: `publicUrl`. */
  loginOrigin?: string;
  /** The key `/admin` and `/api/host/*` need (`HOST_KEY`). Default: none, the TV is open. */
  hostKey?: string;
  version?: string;
  pageAssets?: () => PageAssets;
  collectionsDir: string;
  musicBrainz?: MusicBrainzClient;
  /** The AI second opinion of the Year check. Default: none, the check uses MusicBrainz only. */
  yearAi?: YearAi;
  now?: () => Date;
  random?: () => number;
};

const toHttpError = (error: unknown): unknown => {
  if (error instanceof Refusal) {
    return new HttpError(constants.HTTP_STATUS_BAD_REQUEST, error.message);
  }

  if (error instanceof MusicError) {
    return new HttpError(constants.HTTP_STATUS_CONFLICT, error.code);
  }

  return error;
};

const answerRefusalOrMusicProblem: ErrorRequestHandler = (error, _req, _res, next) => next(toHttpError(error));

/** Resolves when the look-ahead of a Collection with only Spotify links has nothing left to load. */
export const whenDeckIdle = (app: Express): Promise<void> =>
  (app.locals.deckIdle as (() => Promise<void>) | undefined)?.() ?? Promise.resolve();

/** Stops the game clock and the Background music, so nothing runs on a closed store (shutdown, end of a test). */
export const stopApp = (app: Express): void => (app.locals.stopTimers as (() => void) | undefined)?.();

export const createApp = ({
  store,
  rootDir,
  publicUrl,
  loginOrigin,
  hostKey,
  log = () => undefined,
  version = buildVersion(path.join(rootDir, 'public')),
  pageAssets = () => readBuiltAssets(path.join(rootDir, 'public')),
  music = createFakeMusic(),
  collectionsDir,
  musicBrainz = createFakeMusicBrainz(),
  yearAi,
  stealMs,
  clockMs,
  awayAfterMs,
  now = () => new Date(),
  random = Math.random,
  covers = async () => null,
  onClockTimer,
}: AppOptions): Express => {
  const app = createAppServer({
    name: NAME,
    rootDir,
    manifest,
    release: version,
    csp: { 'img-src': COVER_SOURCES },
    guards: requestGuards({ publicUrl, loginUrl: loginOrigin }),
  });
  const songEdits = createSongEdits({ store });
  moveFixedYears({
    store,
    dir: collectionsDir,
    log: (message) => console.error(`[${NAME}] ${message}`),
  }).catch((error: unknown) => console.error(`[${NAME}] moving the Fixed years failed`, error));
  const switchedOffSongs = createSwitchedOffSongs({ store });
  const collections = createCollections({
    store,
    dir: collectionsDir,
    switchedOff: switchedOffSongs.list,
    edits: songEdits.get,
    afterCollectionChoice: () => speaker.backgroundMusic.startIfIdle(),
  });
  const nowMs = (): number => now().getTime();
  const yearCheck = createYearCheck({
    dir: collectionsDir,
    client: musicBrainz,
    ai: yearAi,
    yearCheckSongs: createYearCheckSongs({ catalog: collections.catalog, hasAi: yearAi !== undefined, now: nowMs }),
  });
  const missingKey = hostKey ? 'no-api-key' : 'no-host-key';
  const yearAiState = yearAi ? 'on' : missingKey;
  const musicSettings = createMusicSettings(store);
  const { game, hub, speaker, effects, deckLoader, changeGame, endGame, forgetSpotifyData, resume, stop } =
    createGameRuntime({
      store,
      log,
      music,
      musicSettings,
      pickedSongs: async () => (await collections.buildGameDeck()).cards,
      switchedOff: switchedOffSongs.list,
      covers,
      stealMs,
      clockMs,
      awayAfterMs,
      now: nowMs,
      onClockTimer,
    });
  app.locals.stopTimers = stop;
  app.locals.deckIdle = deckLoader.idle;
  resume().catch((error: unknown) => console.error(`[${NAME}] clock sync failed`, error));

  const musicRoutes = createMusicRoutes({
    music,
    settings: musicSettings,
    speaker,
    publicUrl,
    loginOrigin,
    now: nowMs,
  });
  const hostActions = createHostActionRoutes(game);
  const gameRoutes = createGameRoutes({
    hostActions,
    game,
    changeGame,
    endGame,
    forgetSpotifyData,
    music,
    speakerPicked: musicRoutes.speakerPicked,
    buildGameDeck: collections.buildGameDeck,
    deckLoader,
    switchedOffSongs,
    effects,
    now: nowMs,
    random,
  });
  const songRoutes = createSongRoutes({
    catalog: collections.catalog,
    findSongsToCheck: yearCheck.findSongsToCheck,
    confirmYear: async (spotifyId, year) => {
      const written = await writeConfirmedYear({ dir: collectionsDir, spotifyId, year });

      if (written) {
        yearCheck.forget(spotifyId);
      }

      return written;
    },
    switchedOffSongs,
    game,
    changeGame,
    speaker,
    songEdits,
  });
  const playerRoutes = createPlayerRoutes({ game, hostActions, hub, changeGame, now });

  const api = express.Router();
  api.use(requestLog(log, async (token) => (token ? findPlayerByKey(await game.get(), token)?.name : undefined)));
  api.use(createHostKeyRoutes(hostKey));
  api.use(
    '/host',
    requireHostKey(hostKey),
    express.Router().get('/session', (_req, res) => void res.status(constants.HTTP_STATUS_NO_CONTENT).end()),
    createHostRoutes({ game, hub, publicUrl, afterTvOpen: speaker.backgroundMusic.startIfIdle }),
    hostActions.host,
    musicRoutes.host,
    collections.host,
    songRoutes.host,
    createYearRoutes(yearCheck, yearAiState).host,
    gameRoutes.host,
  );
  api.get('/spotify/callback', musicRoutes.callback);
  api.use(playerRoutes, gameRoutes.player);
  api.use('/player/phone-host', hostActions.phoneHost);
  api.use((_req, res) => void res.status(constants.HTTP_STATUS_NOT_FOUND).json({ error: 'not-found' }));
  app.use('/api', api);

  const renderShell: express.RequestHandler = (_req, res) => res.render('index', { version, assets: pageAssets() });
  app.get('/', renderShell);
  app.get('/admin', (req, res, next) => {
    if (!hostKeyHeld(req, hostKey)) {
      res.status(constants.HTTP_STATUS_UNAUTHORIZED);
    }

    renderShell(req, res, next);
  });
  app.use(answerRefusalOrMusicProblem);
  app.use(jsonErrorHandler);

  return app;
};
