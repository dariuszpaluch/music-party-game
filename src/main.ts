import os from 'os';
import path from 'path';

import { config } from './config';
import { createApp, NAME } from './server/app';
import {
  buildVersion,
  describeAppStore,
  getAppStore,
  initErrorTracking,
  listen,
  requireEnv,
  type Kv,
} from './server/core';
import type { Log } from './server/game/gameLog';
import { createCoverLookup } from './server/music/cover';
import { createFakeMusic } from './server/music/fakeMusic';
import type { MusicBackend } from './server/music/musicPlayer';
import { createSpotifyMusic } from './server/music/spotifyMusic';
import type { PageAssets } from './server/web/pageAssets';
import { createMusicBrainz } from './server/years/musicBrainz';

/** Spotify takes an `http` return address only on this IP, so locally the host screen runs here too. */
export const LOOPBACK_HOST = '127.0.0.1';

/** The first IPv4 address of this machine in the local network: the phones reach the dev app there. */
const lanUrl = (port: number): string | undefined => {
  const address = Object.values(os.networkInterfaces())
    .flat()
    .find((entry) => entry?.family === 'IPv4' && !entry.internal)?.address;

  return address && `http://${address}:${port}`;
};

export const joinUrl = (): string | undefined =>
  config.publicUrl ?? (config.isProduction ? undefined : lanUrl(config.port));

/**
 * The real Spotify backend when the app has keys; otherwise the in-memory fake, so `pnpm dev` works without setup.
 * Production never gets here without keys: `requireEnv` stops the start first.
 */
const musicFromEnv = (store: Kv): MusicBackend => {
  const { spotifyClientId: clientId, spotifyClientSecret: clientSecret } = config;

  if (!clientId || !clientSecret) {
    console.warn(`[${NAME}] SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET is not set: using a fake speaker`);

    return { ...createFakeMusic(), fake: true };
  }

  return createSpotifyMusic({ store, clientId, clientSecret });
};

export const logLine = (line: string): void => console.info(`${new Date().toISOString()} [${NAME}] ${line}`);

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
    loginOrigin: config.loginUrl ?? (config.isProduction ? undefined : `http://${LOOPBACK_HOST}:${config.port}`),
    hostKey: config.hostKey,
    log,
    music: musicFromEnv(store),
    decksDir: config.decksDir,
    musicBrainz: createMusicBrainz({ contact: config.musicBrainzContact }),
    covers: createCoverLookup(),
    version,
    pageAssets,
  });
};

if (require.main === module) {
  listen(createMusicParty(), config.port, NAME);
}
