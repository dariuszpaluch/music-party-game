import path from 'path';

import { getPort } from './server/core';

const DEFAULT_PORT = 3007;
const DEFAULT_COLLECTIONS_DIR = './decks';

const urlOrIgnored = (name: string): string | undefined => {
  const value = process.env[name];

  if (!value) {
    return undefined;
  }

  if (URL.canParse(value)) {
    return value;
  }

  console.warn(`[music-party] ${name} "${value}" is not a URL, ignored`);

  return undefined;
};

export const config = {
  isProduction: process.env.NODE_ENV === 'production',
  /** `PORT`; 3000 in Docker. */
  port: getPort(DEFAULT_PORT),
  /** Folder with `views/` and `public/` (`APP_ROOT_DIR`). `pnpm dev` runs `src/dev.ts` with tsx and points it to `build/`. */
  rootDir: process.env.APP_ROOT_DIR ? path.resolve(process.env.APP_ROOT_DIR) : __dirname,
  /** Origin the phones open (`MUSIC_PARTY_PUBLIC_URL`); it goes into the QR code. */
  publicUrl: urlOrIgnored('MUSIC_PARTY_PUBLIC_URL'),
  /** Origin of the Spotify redirect URI and of the login links (`MUSIC_PARTY_LOGIN_URL`). Default: `publicUrl`. */
  loginUrl: urlOrIgnored('MUSIC_PARTY_LOGIN_URL'),
  /** `HOST_KEY`: when set, `/admin` and `/api/host/*` need it. Empty means no key. */
  hostKey: process.env.HOST_KEY || undefined,
  /** The Spotify app. Without both, the app uses a fake speaker. */
  spotifyClientId: process.env.SPOTIFY_CLIENT_ID || undefined,
  spotifyClientSecret: process.env.SPOTIFY_CLIENT_SECRET || undefined,
  /**
   * Folder of the collection CSV files (`COLLECTIONS_DIR`, or the old name `DECKS_DIR`). Without both, `pnpm dev` uses
   * `DEV_COLLECTIONS_DIR` from `nodemon.json`: the sample Collection.
   */
  collectionsDir:
    process.env.COLLECTIONS_DIR || process.env.DECKS_DIR || process.env.DEV_COLLECTIONS_DIR || DEFAULT_COLLECTIONS_DIR,
  /** Contact in the User-Agent of MusicBrainz requests (`MUSICBRAINZ_CONTACT`). */
  musicBrainzContact: process.env.MUSICBRAINZ_CONTACT || undefined,
} as const;
