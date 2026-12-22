import express, { type ErrorRequestHandler, type Express } from 'express';
import path from 'path';

import { requestLog } from './actionLog';
import { createCollections } from './collections/collectionRoutes';
import { createDeckLoader, LOOK_AHEAD } from './collections/deckLoader';
import { buildVersion, createAppServer, HttpError, jsonErrorHandler, pwaManifest, type Kv } from './core';
import { settleClock } from './game/clock';
import { createClockTimer, type ClockTimer } from './game/clockTimer';
import { endGame } from './game/ending';
import type { Log } from './game/gameLog';
import { createGameRoutes } from './game/gameRoutes';
import { createChangeGame, createGameDocument, type ChangeGame } from './game/gameStore';
import { findPlayerByKey } from './game/lobby';
import { withMusic } from './game/musicEffect';
import { Refusal } from './game/refusal';
import { withClockOverride } from './game/settings';
import { createTurnEffects } from './game/turnEffects';
import { createHostRoutes } from './host/hostRoutes';
import { COVER_SOURCES } from './music/cover';
import { createFakeMusic } from './music/fakeMusic';
import { MusicError, type MusicBackend } from './music/musicPlayer';
import { createMusicRoutes } from './music/musicRoutes';
import { createPlayerRoutes } from './player/playerRoutes';
import { createHub } from './realtime/hub';
import { createHostKeyRoutes, hostKeyHeld, requireHostKey } from './security/hostKey';
import { requestGuards } from './security/requestGuards';
import { createSongEdits } from './songs/songEdits';
import { createSongRoutes } from './songs/songRoutes';
import { createSwitchedOffSongs } from './songs/switchedOffSongs';
import { readBuiltAssets, type PageAssets } from './web/pageAssets';
import { createFakeMusicBrainz } from './years/fakeMusicBrainz';
import type { MusicBrainzClient } from './years/musicBrainz';
import { createYears } from './years/yearRoutes';

export const NAME = 'music-party';
const HTTP_NOT_FOUND = 404;
const HTTP_UNAUTHORIZED = 401;
const HTTP_BAD_REQUEST = 400;
/** A reload of the TV page closes its stream for a moment: the Background music waits this long before it stops (ms). */
const NO_TV_GRACE_MS = 10_000;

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

export type AppOptions = {
  store: Kv;
  rootDir: string;
  /** Origin the phones open (`MUSIC_PARTY_PUBLIC_URL`). Default: the origin of the TV's request. */
  publicUrl?: string;
  /** Origin Spotify sends the host back to after the login (`MUSIC_PARTY_LOGIN_URL`). Default: `publicUrl`. */
  loginOrigin?: string;
  /** The key `/admin` and `/api/host/*` need (`HOST_KEY`). Default: none, the TV is open. */
  hostKey?: string;
  log?: Log;
  version?: string;
  pageAssets?: () => PageAssets;
  music?: MusicBackend;
  collectionsDir: string;
  musicBrainz?: MusicBrainzClient;
  /** Fixed length of the Steal window in ms; 0 = no window. A function is read at each change. Default: the "steal window" setting. */
  stealMs?: number | (() => number);
  /** Fixed length of every turn clock (the Selection, the Answer step) in ms. Default: the settings. */
  clockMs?: number;
  /** How long a phone may hold no stream before its player is an Away player, in ms. Default: a minute. */
  awayAfterMs?: number;
  now?: () => Date;
  /** Gets the clock timer: the e2e server moves `now` to a deadline, then calls `sync` to end the clock at once. */
  onClockTimer?: (clockTimer: ClockTimer) => void;
  random?: () => number;
  /** `clear` forgets the cached covers: they are Spotify data, which a game must not keep after it ends. */
  covers?: ((spotifyId: string) => Promise<string | null>) & { clear?: () => void };
};

/** A rule refused a Move: answer 400 `{ error: code }`. */
const refusalAnswer: ErrorRequestHandler = (error, _req, _res, next) =>
  next(error instanceof Refusal ? new HttpError(HTTP_BAD_REQUEST, error.message) : error);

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
  const game = createGameDocument(store);
  let noTvTimeout: ReturnType<typeof setTimeout> | undefined;
  // `stopApp` runs before the server closes the TV streams: their close must not start a new timeout.
  let isStopped = false;

  // Only the Background music stops: a Turn song keeps playing when the TV drops for a moment.
  const stopBackgroundMusicWithNoTv = async (): Promise<void> => {
    if (hub.hasTv() || (await game.get()).phase === 'playing') {
      return;
    }

    effects.backgroundMusic.stop();

    try {
      await music.player.pause((await musicRoutes.speaker()).id);
    } catch (error) {
      // A problem of the Background music is silent, as with no speaker or no Spotify login.
      if (!(error instanceof MusicError)) {
        throw error;
      }
    }
  };

  const hub = createHub({
    now: () => now().getTime(),
    log,
    awayAfterMs,
    onLastTvLeft: () => {
      if (isStopped) {
        return;
      }

      clearTimeout(noTvTimeout);
      noTvTimeout = setTimeout(() => {
        stopBackgroundMusicWithNoTv().catch((error: unknown) =>
          console.error(`[${NAME}] background music stop failed:`, error instanceof Error ? error.message : error),
        );
      }, NO_TV_GRACE_MS).unref();
    },
  });
  const saveChange = createChangeGame(game, hub, log);

  const changeWith =
    (waitForCards: boolean): ChangeGame =>
    async (change) => {
      if (waitForCards) {
        await deckLoader.ready();
      }

      const lengths = { stealMs: typeof stealMs === 'function' ? stealMs() : stealMs, clockMs };
      const played = await saveChange((state) =>
        withClockOverride(lengths, () => settleClock(change(state), now().getTime())),
      );
      await clockTimer.sync();
      const { after } = played;

      if (after.table?.upcoming.length && after.table.deck.length < LOOK_AHEAD) {
        deckLoader.refill().catch((error: unknown) => console.error(`[${NAME}] deck loading failed`, error));
      }

      return played;
    };

  const api = express.Router();
  api.use(requestLog(log, async (token) => (token ? findPlayerByKey(await game.get(), token)?.name : undefined)));
  const songEdits = createSongEdits({ store });
  const years = createYears({ store, dir: collectionsDir, client: musicBrainz, edits: songEdits.get });
  const switchedOffSongs = createSwitchedOffSongs({ store });
  const collections = createCollections({
    store,
    dir: collectionsDir,
    years: years.map,
    switchedOff: switchedOffSongs.list,
    edits: songEdits.get,
    afterCollectionChoice: () => effects.backgroundMusic.startIfIdle(),
  });
  const deckLoader = createDeckLoader({
    game,
    saveChange,
    cards: async () => (await collections.buildGameDeck()).cards,
    songData: music.track,
    musicBrainz,
    years,
  });

  const forgetSpotifyData = async (): Promise<void> => {
    covers.clear?.();
    await deckLoader.forget();
  };

  const musicRoutes = createMusicRoutes({
    music,
    store,
    publicUrl,
    loginOrigin,
    quietVolumePlays: async () => {
      const { phase, table } = await game.get();

      return phase === 'playing' ? table?.turn.step !== 'revealed' : !effects.backgroundMusic.isHeld();
    },
    afterSpeakerChoice: () => effects.backgroundMusic.start(),
    holdSpeaker: (play) => effects.backgroundMusic.hold(play),
    now: () => now().getTime(),
  });
  const effects = createTurnEffects({
    game,
    changeGame: changeWith(true),
    player: music.player,
    speaker: musicRoutes.speaker,
    revealVolume: musicRoutes.revealVolume,
    quietVolume: musicRoutes.quietVolume,
    cover: covers,
    backgroundSongs: async () => (await collections.buildGameDeck()).cards.map(({ spotifyId }) => spotifyId),
    random: Math.random,
    canPlayBackground: hub.hasTv,
  });
  const changeGame = withMusic(changeWith(true), effects);
  const endGameChange = withMusic(changeWith(false), effects);
  const clockTimer = createClockTimer({
    game,
    changeGame,
    now: () => now().getTime(),
  });
  onClockTimer?.(clockTimer);

  app.locals.stopTimers = (): void => {
    clockTimer.stop();
    isStopped = true;
    clearTimeout(noTvTimeout);
    effects.backgroundMusic.stop();
  };

  app.locals.deckIdle = deckLoader.idle;
  endGameChange((state) => state)
    .then(async ({ after: state }) => {
      if (state.phase === 'ended') {
        await endGameChange(endGame);
      }

      if (state.phase !== 'playing') {
        await forgetSpotifyData();
      }
    })
    .catch((error: unknown) => console.error(`[${NAME}] clock sync failed`, error));
  const gameRoutes = createGameRoutes({
    game,
    changeGame,
    endGameChange,
    music,
    speakerPicked: musicRoutes.speakerPicked,
    buildGameDeck: collections.buildGameDeck,
    deckLoader: { ...deckLoader, forget: forgetSpotifyData },
    switchedOffSongs,
    effects,
    now: () => now().getTime(),
    random,
  });
  const songRoutes = createSongRoutes({
    catalog: collections.catalog,
    years: years.map,
    switchedOffSongs,
    game,
    changeGame,
    preview: async (spotifyId) => {
      const device = await musicRoutes.speaker();

      await effects.backgroundMusic.hold(async () => {
        if (device.supportsVolume) {
          await music.player.setVolume(await musicRoutes.revealVolume(), device.id);
        }

        return music.player.play(`spotify:track:${spotifyId}`, device.id);
      });
    },
    stopPreview: async () => {
      await music.player.pause((await musicRoutes.speaker()).id);
      await effects.backgroundMusic.release();
    },
    songEdits,
    saveYearEntry: years.save,
  });
  const playerRoutes = createPlayerRoutes({ game, hub, changeGame, now });
  api.use(createHostKeyRoutes(hostKey));
  api.use(
    '/host',
    requireHostKey(hostKey),
    express.Router().get('/session', (_req, res) => void res.status(204).end()),
    createHostRoutes({ game, hub, publicUrl, afterTvOpen: () => effects.backgroundMusic.startIfIdle() }),
    playerRoutes.host,
    musicRoutes.host,
    collections.host,
    songRoutes.host,
    years.host,
    gameRoutes.host,
  );
  api.get('/spotify/callback', musicRoutes.callback);
  api.use(playerRoutes.player, gameRoutes.player);
  api.use((_req, res) => void res.status(HTTP_NOT_FOUND).json({ error: 'not-found' }));
  app.use('/api', api);

  const renderShell: express.RequestHandler = (_req, res) => res.render('index', { version, assets: pageAssets() });
  app.get('/', renderShell);
  app.get('/admin', (req, res, next) => {
    if (!hostKeyHeld(req, hostKey)) {
      res.status(HTTP_UNAUTHORIZED);
    }

    renderShell(req, res, next);
  });
  app.use(refusalAnswer);
  app.use(jsonErrorHandler);

  return app;
};
