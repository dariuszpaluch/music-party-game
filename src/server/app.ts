import express, { type Express } from 'express';
import path from 'path';

import { requestLog } from './actionLog';
import { buildVersion, createAppServer, jsonErrorHandler, pwaManifest, type Kv } from './core';
import { createDeckLoader, LOOK_AHEAD } from './decks/deckLoader';
import { createDecks } from './decks/deckRoutes';
import { settleClock } from './game/clock';
import { createClockTimer, type ClockTimer } from './game/clockTimer';
import { restart } from './game/ending';
import type { Log } from './game/gameLog';
import { createGameRoutes } from './game/gameRoutes';
import { createChangeGame, createGameDocument, type ChangeGame } from './game/gameStore';
import { findPlayerByToken } from './game/lobby';
import { createTurnEffects } from './game/turnEffects';
import { createHostRoutes } from './host/hostRoutes';
import { COVER_SOURCES } from './music/cover';
import { createFakeMusic } from './music/fakeMusic';
import type { MusicBackend } from './music/musicPlayer';
import { createMusicRoutes } from './music/musicRoutes';
import { createPlayerRoutes } from './player/playerRoutes';
import { createHub } from './realtime/hub';
import { createHostKeyRoutes, hostKeyHeld, requireHostKey } from './security/hostKey';
import { requestGuards } from './security/requestGuards';
import { createDisabledSongs } from './songs/disabledSongs';
import { createSongEdits } from './songs/songEdits';
import { createSongRoutes } from './songs/songRoutes';
import { readBuiltAssets, type PageAssets } from './web/pageAssets';
import { createFakeMusicBrainz } from './years/fakeMusicBrainz';
import type { MusicBrainzClient } from './years/musicBrainz';
import { createYears } from './years/yearRoutes';

export const NAME = 'music-party';
const HTTP_NOT_FOUND = 404;
const HTTP_UNAUTHORIZED = 401;

const baseManifest = pwaManifest({
  name: 'Music Party',
  description: 'Muzyczna gra imprezowa: telewizor pokazuje planszę, gracze grają na telefonach',
  backgroundColor: '#0E0F1A', // server side: the manifest cannot read CSS tokens (same as --bg)
});
// The maskable icon has its own file (the mark sits inside the safe circle); the core option would reuse the "any" one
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
  /** Origin the phones open (`MUSIC_PARTY_PUBLIC_URL`). Default: the origin of the host screen's request. */
  publicUrl?: string;
  /** Origin Spotify sends the host back to after the login (`MUSIC_PARTY_LOGIN_URL`). Default: `publicUrl`. */
  loginOrigin?: string;
  /** The key `/admin` and `/api/host/*` need (`HOST_KEY`). Default: none, the host screen is open. */
  hostKey?: string;
  log?: Log;
  version?: string;
  pageAssets?: () => PageAssets;
  music?: MusicBackend;
  decksDir: string;
  musicBrainz?: MusicBrainzClient;
  /**
   * Fixed length of the steal window in ms; 0 = no window (most tests). A function is read at each lock-in (e2e: a game
   * can change it). Default: the "steal window" setting.
   */
  stealMs?: number | (() => number);
  /** Fixed length of every turn clock (the gap pick, the title step) in ms. Default: the settings. e2e: a clock that never runs out by itself. */
  clockMs?: number;
  now?: () => Date;
  /** Gets the clock timer: the e2e server moves `now` to a deadline, then calls `sync` to end the clock at once. */
  onClockTimer?: (timer: ClockTimer) => void;
  random?: () => number;
  /** `clear` forgets the cached covers: they are Spotify data, which a game must not keep after it ends. */
  covers?: ((trackId: string) => Promise<string | null>) & { clear?: () => void };
};

/** Resolves when the look-ahead of a deck with only Spotify links has nothing left to load. */
export const whenDeckIdle = (app: Express): Promise<void> =>
  (app.locals.deckIdle as (() => Promise<void>) | undefined)?.() ?? Promise.resolve();

/** Stops the game clock, so no timer fires on a closed store (shutdown, end of a test). */
export const stopApp = (app: Express): void => (app.locals.stopClock as ClockTimer['stop'] | undefined)?.();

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
  decksDir,
  musicBrainz = createFakeMusicBrainz(),
  stealMs,
  clockMs,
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
  const hub = createHub(() => now().getTime(), log);
  const saveChange = createChangeGame(game, hub, log);

  // Every change may start, freeze or end a clock: the step gets its clock, and the timer arms for the new deadline.
  // A deck that loads its cards from Spotify gets them around the change: the rules never wait for the network.
  // `waitForCards: false` is for the change that ends the game: it never waits for Spotify.
  const changeWith =
    (waitForCards: boolean): ChangeGame =>
    async (change) => {
      if (waitForCards) {
        await deckLoader.ready();
      }

      const next = await saveChange((state) => settleClock(change(state), now().getTime(), clockMs));
      await clockTimer.sync();

      if (next.table?.upcoming.length && next.table.deck.length < LOOK_AHEAD) {
        deckLoader.refill().catch((error: unknown) => console.error(`[${NAME}] deck loading failed`, error));
      }

      return next;
    };

  const changeGame = changeWith(true);
  const endGameChange = changeWith(false);

  const api = express.Router();
  api.use(requestLog(log, async (token) => (token ? findPlayerByToken(await game.get(), token)?.name : undefined)));
  const songEdits = createSongEdits({ store });
  const years = createYears({ store, dir: decksDir, client: musicBrainz, edits: songEdits.get });
  const disabledSongs = createDisabledSongs({ store });
  const decks = createDecks({
    store,
    dir: decksDir,
    years: years.map,
    disabled: disabledSongs.list,
    edits: songEdits.get,
  });
  const deckLoader = createDeckLoader({
    game,
    saveChange,
    cards: async () => (await decks.buildGameDeck()).cards,
    track: music.track,
    musicBrainz,
    years,
  });

  /** The Spotify data of a finished game: the unsure years and the cached covers. */
  const forgetSpotifyData = async (): Promise<void> => {
    covers.clear?.();
    await deckLoader.forget();
  };

  const musicRoutes = createMusicRoutes({
    music,
    store,
    publicUrl,
    loginOrigin,
    guessing: async () => {
      const { phase, table } = await game.get();

      return phase === 'playing' && table?.turn.step !== 'revealed';
    },
    now: () => now().getTime(),
  });
  const effects = createTurnEffects({
    game,
    changeGame,
    player: music.player,
    speaker: musicRoutes.speaker,
    volume: musicRoutes.volume,
    guessVolume: musicRoutes.guessVolume,
    cover: covers,
  });
  const clockTimer = createClockTimer({
    game,
    changeGame,
    effects,
    now: () => now().getTime(),
    stealMs: () => (typeof stealMs === 'function' ? stealMs() : stealMs),
  });
  onClockTimer?.(clockTimer);
  app.locals.stopClock = clockTimer.stop;
  app.locals.deckIdle = deckLoader.idle;
  // A restart: arm the timer again from the saved deadlines (a game saved before the clocks gets its clock here).
  // It never waits for a card: with Spotify down the clock must still run.
  // The Spotify data of a finished game goes now. The end screen needs no resume after a restart, so it is left like
  // "Zakończ grę" leaves it; a game in the lobby only forgets the years.
  endGameChange((state) => state)
    .then(async (state) => {
      if (state.phase === 'ended') {
        await endGameChange(restart);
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
    buildGameDeck: decks.buildGameDeck,
    deckLoader: { ...deckLoader, forget: forgetSpotifyData },
    disabledSongs,
    effects,
    now: () => now().getTime(),
    stealMs,
    random,
  });
  const songRoutes = createSongRoutes({
    catalog: decks.catalog,
    years: years.map,
    disabledSongs,
    game,
    changeGame,
    preview: async (trackId) => {
      const device = await musicRoutes.speaker();

      if (device.supportsVolume) {
        await music.player.setVolume(await musicRoutes.volume(), device.id);
      }

      await music.player.play(`spotify:track:${trackId}`, device.id);
    },
    stopPreview: async () => music.player.pause((await musicRoutes.speaker()).id),
    songEdits,
    saveYearEntry: years.save,
  });
  const playerRoutes = createPlayerRoutes({ game, hub, changeGame, effects, now });
  api.use(createHostKeyRoutes(hostKey));
  // Without `HOST_KEY` there is no access check: the game runs only at home, so anyone on the network may open the host screen
  api.use(
    '/host',
    requireHostKey(hostKey),
    // The host screen asks this first: a 401 means "show the key form"
    express.Router().get('/session', (_req, res) => void res.status(204).end()),
    createHostRoutes({ game, hub, publicUrl }),
    playerRoutes.host,
    musicRoutes.host,
    decks.host,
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
  // The shell holds no secret, and the key form is part of it: without the key the status is 401 and the page still loads
  app.get('/admin', (req, res, next) => {
    if (!hostKeyHeld(req, hostKey)) {
      res.status(HTTP_UNAUTHORIZED);
    }

    renderShell(req, res, next);
  });
  app.use(jsonErrorHandler);

  return app;
};
