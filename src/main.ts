import {
  buildVersion,
  describeAppStore,
  getAppStore,
  getPort,
  initErrorTracking,
  listen,
  requireEnv,
  type Kv,
} from '@home/core';
import os from 'os';
import path from 'path';

import { createApp, NAME } from './server/app';
import { createCoverLookup } from './server/music/cover';
import { createFakeMusic } from './server/music/fakeMusic';
import type { MusicBackend } from './server/music/musicPlayer';
import { createSpotifyMusic } from './server/music/spotifyMusic';
import type { PageAssets } from './server/web/pageAssets';
import { createMusicBrainz } from './server/years/musicBrainz';

const DEFAULT_PORT = 3007;
/** Folder of the edition CSV files when `DECKS_DIR` is not set (the NAS share, as on the dev machine). */
const DEFAULT_DECKS_DIR = '/path/to/decks';
/** Host key outside production, so `pnpm dev` works without setup: open `/host?key=dev-host-key`. */
export const DEV_HOST_KEY = 'dev-host-key';
/** Folder with `views/` and `public/`. `pnpm dev` runs `src/dev.ts` with tsx and points it to `build/`. */
const ROOT_DIR = process.env.APP_ROOT_DIR ? path.resolve(process.env.APP_ROOT_DIR) : __dirname;
/** Spotify takes an `http` return address only on this IP, so locally the host screen runs here too. */
export const LOOPBACK_HOST = '127.0.0.1';

const isProduction = (): boolean => process.env.NODE_ENV === 'production';

/**
 * The first IPv4 address of this machine in the local network: the phones reach the dev app there.
 * @param port - Port of the app.
 * @returns the origin, or undefined without a network.
 */
const lanUrl = (port: number): string | undefined => {
  const address = Object.values(os.networkInterfaces())
    .flat()
    .find((entry) => entry?.family === 'IPv4' && !entry.internal)?.address;
  return address && `http://${address}:${port}`;
};

/**
 * Reads `MUSIC_PARTY_PUBLIC_URL`. A value that is not a URL is ignored with a warning, so a typo does not stop the app;
 * the join link then falls back to the host screen's address.
 * @returns the URL, or undefined.
 */
const publicUrlFromEnv = (): string | undefined => {
  const value = process.env.MUSIC_PARTY_PUBLIC_URL;
  if (!value) return undefined;
  if (URL.canParse(value)) return value;
  console.warn(`[${NAME}] MUSIC_PARTY_PUBLIC_URL "${value}" is not a URL, ignored`);
  return undefined;
};

/**
 * The address the phones open: `MUSIC_PARTY_PUBLIC_URL`, outside production this machine's LAN address by default.
 * @returns the origin, or undefined (the join link then uses the host screen's address).
 */
export const joinUrl = (): string | undefined => publicUrlFromEnv() ?? (isProduction() ? undefined : lanUrl(appPort()));

/** Secret of the host link. */
export const hostKeyFromEnv = (): string => process.env.MUSIC_PARTY_HOST_KEY || DEV_HOST_KEY;

/**
 * The real Spotify backend when the app has keys; otherwise the in-memory fake, so `pnpm dev` works without setup.
 * Production never gets here without keys: `requireEnv` stops the start first.
 * @param store - The app kv store (the tokens live there).
 * @returns the backend.
 */
const musicFromEnv = (store: Kv): MusicBackend => {
  const { SPOTIFY_CLIENT_ID: clientId, SPOTIFY_CLIENT_SECRET: clientSecret } = process.env;
  if (!clientId || !clientSecret) {
    console.warn(`[${NAME}] SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET is not set: using a fake speaker`);
    return createFakeMusic();
  }
  return createSpotifyMusic({ store, clientId, clientSecret });
};

/**
 * Music Party - a party music game: the TV shows the board, guests play on their phones.
 * @param pageAssets - Bundle URLs; default: the Vite manifest of the build. `src/dev.ts` passes the Vite dev URLs.
 * @returns the app, not listening yet.
 */
export const createMusicParty = (pageAssets?: () => PageAssets) => {
  // Same id for the server release and the page (and its browser SDK)
  const version = buildVersion(path.join(ROOT_DIR, 'public'));
  // First, so errors during startup are reported too
  initErrorTracking({ appName: NAME, release: version });
  requireEnv(['MUSIC_PARTY_HOST_KEY', 'SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET']);
  const store = getAppStore();
  console.info(`[${NAME}] Storage: ${describeAppStore()}`);
  return createApp({
    store,
    rootDir: ROOT_DIR,
    hostKey: hostKeyFromEnv(),
    publicUrl: joinUrl(),
    // Spotify takes `http` only on the loopback IP; the phones' LAN address is http
    loginOrigin: isProduction() ? undefined : `http://${LOOPBACK_HOST}:${appPort()}`,
    log: (line) => console.info(`[${NAME}] ${line}`),
    music: musicFromEnv(store),
    decksDir: process.env.DECKS_DIR || DEFAULT_DECKS_DIR,
    musicBrainz: createMusicBrainz({ contact: process.env.MUSICBRAINZ_CONTACT }),
    covers: createCoverLookup(),
    version,
    pageAssets,
  });
};

/** Port of the app, also used by `src/dev.ts`. */
export const appPort = (): number => getPort(DEFAULT_PORT);

if (require.main === module) listen(createMusicParty(), appPort(), NAME);
