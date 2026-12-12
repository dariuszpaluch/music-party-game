import {
  buildVersion,
  describeAppStore,
  getAppStore,
  initErrorTracking,
  listen,
  requireEnv,
  type Kv,
} from '@home/core';
import os from 'os';
import path from 'path';

import { config } from './config';
import { createApp, NAME } from './server/app';
import type { Log } from './server/game/gameLog';
import { createCoverLookup } from './server/music/cover';
import { createFakeMusic } from './server/music/fakeMusic';
import type { MusicBackend } from './server/music/musicPlayer';
import { createSpotifyMusic } from './server/music/spotifyMusic';
import type { PageAssets } from './server/web/pageAssets';
import { createMusicBrainz } from './server/years/musicBrainz';

/** Spotify takes an `http` return address only on this IP, so locally the host screen runs here too. */
export const LOOPBACK_HOST = '127.0.0.1';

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
 * The address the phones open: `MUSIC_PARTY_PUBLIC_URL`, outside production this machine's LAN address by default.
 * @returns the origin, or undefined (the join link then uses the host screen's address).
 */
export const joinUrl = (): string | undefined =>
  config.publicUrl ?? (config.isProduction ? undefined : lanUrl(config.port));

/**
 * The real Spotify backend when the app has keys; otherwise the in-memory fake, so `pnpm dev` works without setup.
 * Production never gets here without keys: `requireEnv` stops the start first.
 * @param store - The app kv store (the tokens live there).
 * @returns the backend.
 */
const musicFromEnv = (store: Kv): MusicBackend => {
  const { spotifyClientId: clientId, spotifyClientSecret: clientSecret } = config;
  if (!clientId || !clientSecret) {
    console.warn(`[${NAME}] SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET is not set: using a fake speaker`);
    return { ...createFakeMusic(), fake: true };
  }
  return createSpotifyMusic({ store, clientId, clientSecret });
};

/**
 * Writes one app line to the terminal, after its time.
 * @param line - The text.
 */
export const logLine = (line: string): void => console.info(`${new Date().toISOString()} [${NAME}] ${line}`);

/**
 * Music Party - a party music game: the TV shows the board, guests play on their phones.
 * @param pageAssets - Bundle URLs; default: the Vite manifest of the build. `src/dev.ts` passes the Vite dev URLs.
 * @param log - Where the lines about requests and the game go; default: the terminal. `src/dev.ts` adds a file.
 * @returns the app, not listening yet.
 */
export const createMusicParty = (pageAssets?: () => PageAssets, log: Log = logLine) => {
  // Same id for the server release and the page (and its browser SDK)
  const version = buildVersion(path.join(config.rootDir, 'public'));
  // First, so errors during startup are reported too
  initErrorTracking({ appName: NAME, release: version });
  requireEnv(['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET']);
  const store = getAppStore();
  console.info(`[${NAME}] Storage: ${describeAppStore()}`);
  return createApp({
    store,
    rootDir: config.rootDir,
    publicUrl: joinUrl(),
    // Spotify takes `http` only on the loopback IP; the phones' LAN address is http
    loginOrigin: config.isProduction ? undefined : `http://${LOOPBACK_HOST}:${config.port}`,
    log,
    music: musicFromEnv(store),
    decksDir: config.decksDir,
    musicBrainz: createMusicBrainz({ contact: config.musicBrainzContact }),
    covers: createCoverLookup(),
    version,
    pageAssets,
  });
};

if (require.main === module) listen(createMusicParty(), config.port, NAME);
