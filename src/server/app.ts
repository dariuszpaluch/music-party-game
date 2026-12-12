import { buildVersion, createAppServer, jsonErrorHandler, pwaManifest, type Kv } from '@home/core';
import express, { type Express } from 'express';
import path from 'path';

import { createDecks } from './decks/deckRoutes';
import { settleClock } from './game/clock';
import { createClockTimer, type ClockTimer } from './game/clockTimer';
import type { Log } from './game/gameLog';
import { createGameRoutes } from './game/gameRoutes';
import { createChangeGame, createGameDocument, type ChangeGame } from './game/gameStore';
import { createTurnEffects } from './game/turnEffects';
import { createHostRoutes } from './host/hostRoutes';
import { COVER_SOURCES } from './music/cover';
import { createFakeMusic } from './music/fakeMusic';
import type { MusicBackend } from './music/musicPlayer';
import { createMusicRoutes } from './music/musicRoutes';
import { createPlayerRoutes } from './player/playerRoutes';
import { createHub } from './realtime/hub';
import { createDisabledSongs } from './songs/disabledSongs';
import { createSongEdits } from './songs/songEdits';
import { createSongRoutes } from './songs/songRoutes';
import { readBuiltAssets, type PageAssets } from './web/pageAssets';
import { createFakeMusicBrainz } from './years/fakeMusicBrainz';
import type { MusicBrainzClient } from './years/musicBrainz';
import { createYears } from './years/yearRoutes';

export const NAME = 'music-party';
const HTTP_NOT_FOUND = 404;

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

type AppOptions = {
  /** kv store; tests pass `new KvStore(':memory:')`. */
  store: Kv;
  /** Folder with `views/` and `public/` (the compiled dir in production). */
  rootDir: string;
  /** Origin the phones open (`MUSIC_PARTY_PUBLIC_URL`). Default: the origin of the host screen's request. */
  publicUrl?: string;
  /** Origin Spotify sends the host back to after the login. Default: `publicUrl`. */
  loginOrigin?: string;
  /** Where the lines about requests and the game go. Default: nowhere (tests); `main.ts` passes the terminal. */
  log?: Log;
  /** Version of the client files. Default: computed from `rootDir/public`. */
  version?: string;
  /** Bundle URLs for the page. Default: the Vite manifest in `rootDir/public`. */
  pageAssets?: () => PageAssets;
  /** Spotify login and the speaker. Default: the in-memory fake (dev without Spotify keys, tests). */
  music?: MusicBackend;
  /** Folder with the edition CSV files (`DECKS_DIR`). Tests pass the fixture folder. */
  decksDir: string;
  /** MusicBrainz search for the original years. Default: a fake that finds nothing (tests, e2e). */
  musicBrainz?: MusicBrainzClient;
  /**
   * Fixed length of the steal window in ms; 0 = no window (most tests). A function is read at each lock-in (e2e: a game
   * can change it). Default: the "steal window" setting.
   */
  stealMs?: number | (() => number);
  /** Fixed length of every turn clock (the gap pick, the title step) in ms. Default: the settings. e2e: a clock that never runs out by itself. */
  clockMs?: number;
  /** Clock; tests may fix it. */
  now?: () => Date;
  /** Gets the clock timer: the e2e server moves `now` to a deadline, then calls `sync` to end the clock at once. */
  onClockTimer?: (timer: ClockTimer) => void;
  /** Random function for the deck shuffle and the turn order; tests fix it. */
  random?: () => number;
  /** Cover image of a revealed track. Default: none (tests, e2e); `main.ts` passes the Spotify oEmbed lookup. */
  covers?: (trackId: string) => Promise<string | null>;
};

/**
 * Stops the game clock of an app built by `createApp` (shutdown, end of a test), so no timer fires on a closed store.
 * @param app - The app.
 */
export const stopApp = (app: Express): void => (app.locals.stopClock as ClockTimer['stop'] | undefined)?.();

/**
 * Builds the Express app: the phone page at `/`, the host page at `/admin`, the JSON API and the SSE streams at
 * `/api`, and `/healthz` from core.
 * @param options - Store, root dir and page assets.
 * @returns the app, not listening yet.
 */
export const createApp = ({
  store,
  rootDir,
  publicUrl,
  loginOrigin,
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
  });
  const game = createGameDocument(store);
  const hub = createHub(() => now().getTime(), log);
  const saveChange = createChangeGame(game, hub, log);
  // Every change may start, freeze or end a clock: the step gets its clock, and the timer arms for the new deadline
  const changeGame: ChangeGame = async (change) => {
    const next = await saveChange((state) => settleClock(change(state), now().getTime(), clockMs));
    await clockTimer.sync();
    return next;
  };

  const api = express.Router();
  api.use((req, res, next) => {
    // The path only: queries carry seat tokens and the Spotify login code. The hub logs the streams.
    const request = `${req.method} ${req.baseUrl}${req.path}`;
    const started = Date.now();
    if (!req.path.endsWith('/events'))
      res.on('close', () => log(`${request} ${res.statusCode} ${Date.now() - started}ms`));
    next();
  });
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
  // A restart: arm the timer again from the saved deadlines (a game saved before the clocks gets its clock here)
  changeGame((state) => state).catch((error: unknown) => console.error(`[${NAME}] clock sync failed`, error));
  const gameRoutes = createGameRoutes({
    game,
    changeGame,
    music,
    speakerPicked: musicRoutes.speakerPicked,
    buildGameDeck: decks.buildGameDeck,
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
      if (device.supportsVolume) await music.player.setVolume(await musicRoutes.volume(), device.id);
      await music.player.play(`spotify:track:${trackId}`, device.id);
    },
    stopPreview: async () => music.player.pause((await musicRoutes.speaker()).id),
    songEdits,
    saveYearEntry: years.save,
  });
  const playerRoutes = createPlayerRoutes({ game, hub, changeGame, effects, now });
  // No access check: the game runs only at home, so anyone on the network may open the host screen
  api.use(
    '/host',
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
  app.get('/admin', renderShell);
  app.use(jsonErrorHandler);
  return app;
};
