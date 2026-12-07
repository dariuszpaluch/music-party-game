import {
  buildVersion,
  describeAppStore,
  getAppStore,
  getPort,
  initErrorTracking,
  listen,
  requireEnv,
} from '@home/core';
import path from 'path';
import { createApp, NAME } from './server/app';
import type { PageAssets } from './server/web/pageAssets';

const DEFAULT_PORT = 3007;
/** Host key outside production, so `pnpm dev` works without setup: open `/host?key=dev-host-key`. */
export const DEV_HOST_KEY = 'dev-host-key';
/** Folder with `views/` and `public/`. `pnpm dev` runs `src/dev.ts` with tsx and points it to `build/`. */
const ROOT_DIR = process.env.APP_ROOT_DIR ? path.resolve(process.env.APP_ROOT_DIR) : __dirname;

/**
 * Reads `PUBLIC_URL`. A value that is not a URL is ignored with a warning, so a typo does not stop the app;
 * the join link then falls back to the host screen's address.
 * @returns the URL, or undefined.
 */
const publicUrlFromEnv = (): string | undefined => {
  const value = process.env.PUBLIC_URL;
  if (!value) return undefined;
  if (URL.canParse(value)) return value;
  console.warn(`[${NAME}] PUBLIC_URL "${value}" is not a URL, ignored`);
  return undefined;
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
  requireEnv(['MUSIC_PARTY_HOST_KEY']);
  const store = getAppStore();
  console.info(`[${NAME}] Storage: ${describeAppStore()}`);
  return createApp({
    store,
    rootDir: ROOT_DIR,
    hostKey: process.env.MUSIC_PARTY_HOST_KEY || DEV_HOST_KEY,
    publicUrl: publicUrlFromEnv(),
    version,
    pageAssets,
  });
};

/** Port of the app, also used by `src/dev.ts`. */
export const appPort = (): number => getPort(DEFAULT_PORT);

if (require.main === module) listen(createMusicParty(), appPort(), NAME);
