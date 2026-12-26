import os from 'os';
import path from 'path';

import { config } from './config';
import { createApp, NAME } from './server/app';
import { buildVersion, describeAppStore, getAppStore, initErrorTracking, listen, type Kv } from './server/core';
import type { Log } from './server/game/gameLog';
import { createCoverLookup } from './server/music/cover';
import { createFakeMusic } from './server/music/fakeMusic';
import type { MusicBackend } from './server/music/musicPlayer';
import { readCover, readTags } from './server/music/readTags';
import { createSpotifyMusic } from './server/music/spotifyMusic';
import type { PageAssets } from './server/web/pageAssets';
import { createClaudeYears } from './server/years/claudeYears';
import { createMusicBrainz } from './server/years/musicBrainz';
import type { YearAi } from './server/years/yearCheck';

/** Spotify takes an `http` return address only on this IP, so locally the TV runs here too. */
export const LOOPBACK_HOST = '127.0.0.1';

const lanUrl = (port: number): string | undefined => {
  const address = Object.values(os.networkInterfaces())
    .flat()
    .find((entry) => entry?.family === 'IPv4' && !entry.internal)?.address;

  return address && `http://${address}:${port}`;
};

export const joinUrl = (): string | undefined =>
  config.publicUrl ?? (config.isProduction ? undefined : lanUrl(config.port));

/** Throws in production when no Music source is set up. */
const requireMusicSource = (): void => {
  const { isProduction, spotifyClientId, spotifyClientSecret, musicDir } = config;

  if (isProduction && !musicDir && !(spotifyClientId && spotifyClientSecret)) {
    throw new Error('Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET, or set MUSIC_DIR to play only Song files');
  }
};

/** Null in production without the Spotify keys: then only Song files play. */
const musicFromEnv = (store: Kv): MusicBackend | null => {
  const { spotifyClientId: clientId, spotifyClientSecret: clientSecret } = config;

  if (clientId && clientSecret) {
    return createSpotifyMusic({ store, clientId, clientSecret });
  }

  const reason = `[${NAME}] SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET is not set`;

  if (config.isProduction) {
    console.warn(`${reason}: only Song files play`);

    return null;
  }

  console.warn(`${reason}: using a fake speaker`);

  return { ...createFakeMusic(), fake: true };
};

export const logLine = (line: string): void => console.info(`${new Date().toISOString()} [${NAME}] ${line}`);

const yearAiFromEnv = (log: Log): YearAi | undefined => {
  const { anthropicApiKey: apiKey, yearAiModel: model, yearAiLimit: limit } = config;

  return apiKey ? { client: createClaudeYears({ apiKey, model, log }), limit } : undefined;
};

export const createMusicParty = (pageAssets?: () => PageAssets, log: Log = logLine) => {
  const version = buildVersion(path.join(config.rootDir, 'public'));
  initErrorTracking({ appName: NAME, release: version });
  requireMusicSource();
  const store = getAppStore();
  console.info(`[${NAME}] Storage: ${describeAppStore()}`);

  return createApp({
    store,
    rootDir: config.rootDir,
    publicUrl: joinUrl(),
    loginOrigin: config.loginUrl ?? (config.isProduction ? undefined : `http://${LOOPBACK_HOST}:${config.port}`),
    hostKey: config.hostKey,
    log,
    music: musicFromEnv(store),
    collectionsDir: config.collectionsDir,
    musicDir: config.musicDir,
    readTags,
    readCover,
    musicBrainz: createMusicBrainz({ contact: config.musicBrainzContact }),
    yearAi: yearAiFromEnv(log),
    covers: createCoverLookup(),
    version,
    pageAssets,
  });
};

if (require.main === module) {
  listen(createMusicParty(), config.port, NAME);
}
