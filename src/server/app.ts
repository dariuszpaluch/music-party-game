import express, { type ErrorRequestHandler, type Express } from 'express';
import { constants } from 'http2';
import path from 'path';

import type { Song } from '../shared/collections';
import { HOST_SENDER_PATHS } from '../shared/hostActions';
import { requestLog } from './actionLog';
import { createCollections } from './collections/collectionRoutes';
import { writeConfirmedYear } from './collections/confirmedYear';
import { buildVersion, createAppServer, HttpError, jsonErrorHandler, type Kv } from './core';
import { createGameRoutes } from './game/gameRoutes';
import { createGameRuntime, type GameRuntimeOptions } from './game/gameRuntime';
import { findPlayerByKey } from './game/lobby';
import { Refusal } from './game/refusal';
import { createHostRoutes } from './host/hostRoutes';
import { COVER_SOURCES } from './music/cover';
import { createCoverRoutes } from './music/coverRoutes';
import { createFakeMusic } from './music/fakeMusic';
import { MusicError } from './music/musicPlayer';
import { createMusicRoutes } from './music/musicRoutes';
import { createMusicSettings } from './music/musicSettings';
import { createSongFileRoutes } from './music/songFileRoutes';
import { createHostActionRoutes } from './player/hostActionRoutes';
import { createPlayerRoutes } from './player/playerRoutes';
import { createHostKeyRoutes, requireHostKey } from './security/hostKey';
import { requestGuards } from './security/requestGuards';
import { createPlayHistory } from './songs/playHistory';
import { createSongEdits } from './songs/songEdits';
import { createSongRoutes } from './songs/songRoutes';
import { createSwitchedOffSongs } from './songs/switchedOffSongs';
import { createPageRoutes, pageManifest } from './web/page';
import { readBuiltAssets, type PageAssets } from './web/pageAssets';
import { moveFixedYears } from './years/moveFixedYears';
import type { MusicBrainzClient } from './years/musicBrainz';
import { createSavedYearCheck } from './years/savedYearCheck';
import { createYearCheck, type YearAi } from './years/yearCheck';
import { createYearCheckSongs } from './years/yearCheckSongs';
import { createYearRoutes } from './years/yearRoutes';

export const NAME = 'music-party';

export type AppOptions = Partial<
  Pick<
    GameRuntimeOptions,
    'log' | 'music' | 'readTags' | 'readCover' | 'covers' | 'stealMs' | 'clockMs' | 'awayAfterMs' | 'onClockTimer'
  >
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
  /** Folder with the Song files (`MUSIC_DIR`). Default: none, the app ignores the `file` column of the Collections. */
  musicDir?: string;
  musicBrainz: MusicBrainzClient;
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

/** Stops the game clock, the Background music and the Year check, so nothing runs on a closed store (shutdown, end of a test). */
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
  musicDir,
  readTags,
  readCover,
  musicBrainz,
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
    manifest: pageManifest,
    release: version,
    csp: { 'img-src': COVER_SOURCES },
    guards: requestGuards({ publicUrl, loginUrl: loginOrigin }),
  });

  const showMusicChange = (): void => hub.showHostDataChange('music');
  const showCollectionsChange = (): void => hub.showHostDataChange('collections', 'music');

  const songEdits = createSongEdits({ store });
  const switchedOffSongs = createSwitchedOffSongs({ store, onSave: showCollectionsChange });
  const playHistory = createPlayHistory({ store });
  const musicSettings = createMusicSettings(store, showMusicChange);

  const hasSongFiles = musicDir !== undefined;

  const collections = createCollections({
    store,
    dir: collectionsDir,
    hasSongFiles,
    switchedOff: switchedOffSongs.list,
    edits: songEdits.get,
    chances: playHistory.chances,
    afterCollectionChoice: () => {
      showCollectionsChange();

      return speaker.backgroundMusic.startIfIdle();
    },
  });

  const pickedSongs = async (): Promise<Song[]> => (await collections.buildGameDeck()).cards;

  const nowMs = (): number => now().getTime();
  const {
    game,
    hub,
    tvSource,
    speaker,
    effects,
    deckLoader,
    changeGame,
    endGame,
    forgetSpotifyData,
    songCovers,
    startSavedGame,
    stop,
  } = createGameRuntime({
    store,
    log,
    music,
    musicSettings,
    musicDir,
    readTags,
    readCover,
    pickedSongs,
    switchedOnSongs: collections.switchedOnSongs,
    switchedOff: switchedOffSongs.list,
    playHistory,
    covers,
    stealMs,
    clockMs,
    awayAfterMs,
    now: nowMs,
    onClockTimer,
  });
  app.locals.deckIdle = deckLoader.idle;

  const yearCheck = createYearCheck({
    saved: createSavedYearCheck(store),
    dir: collectionsDir,
    hasSongFiles,
    client: musicBrainz,
    ai: yearAi,
    yearCheckSongs: createYearCheckSongs({ catalog: collections.catalog, hasAi: yearAi !== undefined, now: nowMs }),
  });

  app.locals.stopTimers = () => {
    stop();
    yearCheck.suspend();
  };

  const missingKey = hostKey ? 'no-api-key' : 'no-host-key';
  const yearAiState = yearAi ? 'on' : missingKey;

  const hostActions = createHostActionRoutes(game);
  collections.addHostActions(hostActions);
  const musicRoutes = createMusicRoutes({
    hostActions,
    music,
    settings: musicSettings,
    pickedSources: async () => {
      const { cards, isSpotifyNeeded } = await collections.buildGameDeck();

      return {
        canPlaySongFiles: cards.some(({ sources }) => sources.file !== undefined),
        isSpotifyNeeded,
      };
    },
    speaker,
    game,
    publicUrl,
    loginOrigin,
    afterSpeakerChoice: effects.moveToPickedSpeaker,
    afterLogin: () => {
      showMusicChange();

      return effects.retryTurn();
    },
    now: nowMs,
  });

  const startMusicForOpenedTv = async (): Promise<void> => {
    await speaker.backgroundMusic.startIfIdle();
    await effects
      .playForOpenedTv()
      .catch((error: unknown) => console.error(`[${NAME}] music after a TV opened failed:`, error));
  };

  const gameRoutes = createGameRoutes({
    hostActions,
    game,
    changeGame,
    endGame,
    forgetSpotifyData,
    isSpotifyConnected: music?.connected ?? (async () => false),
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
    confirmYear: async (songId, year) => {
      const written = await writeConfirmedYear({ dir: collectionsDir, songId, year });

      if (written) {
        yearCheck.forget(songId);
        showCollectionsChange();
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
    HOST_SENDER_PATHS.tv,
    requireHostKey(hostKey),
    express.Router().get('/session', (_req, res) => void res.status(constants.HTTP_STATUS_NO_CONTENT).end()),
    createHostRoutes({ game, hub, publicUrl, afterTvOpen: startMusicForOpenedTv }),
    hostActions.routers.tv,
    musicRoutes.host,
    ...(tvSource ? [createSongFileRoutes(tvSource)] : []),
    songRoutes.host,
    createYearRoutes(yearCheck, yearAiState).host,
    gameRoutes.host,
  );
  api.get('/spotify/callback', musicRoutes.callback);
  api.use(createCoverRoutes(songCovers));
  api.use(playerRoutes, gameRoutes.player);
  api.use(HOST_SENDER_PATHS.phoneHost, hostActions.routers.phoneHost);
  api.use((_req, res) => void res.status(constants.HTTP_STATUS_NOT_FOUND).json({ error: 'not-found' }));
  app.use('/api', api);

  app.use(createPageRoutes({ version, pageAssets, hostKey }));
  app.use(answerRefusalOrMusicProblem);
  app.use(jsonErrorHandler);

  moveFixedYears({
    store,
    dir: collectionsDir,
    log: (message) => console.error(`[${NAME}] ${message}`),
  })
    .catch((error: unknown) => console.error(`[${NAME}] moving the Fixed years failed`, error))
    .then(yearCheck.resume)
    .catch((error: unknown) => console.error(`[${NAME}] the Year check did not go on after the start`, error));
  startSavedGame().catch((error: unknown) => console.error(`[${NAME}] clock sync failed`, error));

  return app;
};
