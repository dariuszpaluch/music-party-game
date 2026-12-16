import path from 'path';

// Core reads its own variables (DATA_DIR, BACKUP_DIR, SENTRY_DSN) itself.
// The core import also loads `.env` (core imports `dotenv/config`), so it must stay before the reads below.
import { getPort } from './server/core';

const DEFAULT_PORT = 3007;
const DEFAULT_DECKS_DIR = './decks';

/**
 * Reads `MUSIC_PARTY_PUBLIC_URL`. A value that is not a URL is ignored with a warning, so a typo does not stop the app;
 * the join link then falls back to the host screen's address.
 */
const publicUrlOf = (value: string | undefined): string | undefined => {
  if (!value) return undefined;
  if (URL.canParse(value)) return value;
  console.warn(`[music-party] MUSIC_PARTY_PUBLIC_URL "${value}" is not a URL, ignored`);
  return undefined;
};

export const config = {
  isProduction: process.env.NODE_ENV === 'production',
  /** `PORT`; 3000 in Docker. */
  port: getPort(DEFAULT_PORT),
  /** Folder with `views/` and `public/` (`APP_ROOT_DIR`). `pnpm dev` runs `src/dev.ts` with tsx and points it to `build/`. */
  rootDir: process.env.APP_ROOT_DIR ? path.resolve(process.env.APP_ROOT_DIR) : __dirname,
  /** Origin the phones open (`MUSIC_PARTY_PUBLIC_URL`); it goes into the QR code. */
  publicUrl: publicUrlOf(process.env.MUSIC_PARTY_PUBLIC_URL),
  /** `HOST_KEY`: when set, `/admin` and `/api/host/*` need it. Empty means no key. */
  hostKey: process.env.HOST_KEY || undefined,
  /** The Spotify app. Without both, the app uses a fake speaker. */
  spotifyClientId: process.env.SPOTIFY_CLIENT_ID || undefined,
  spotifyClientSecret: process.env.SPOTIFY_CLIENT_SECRET || undefined,
  /** Folder of the edition CSV files (`DECKS_DIR`). */
  decksDir: process.env.DECKS_DIR || DEFAULT_DECKS_DIR,
  /** Contact in the User-Agent of MusicBrainz requests (`MUSICBRAINZ_CONTACT`). */
  musicBrainzContact: process.env.MUSICBRAINZ_CONTACT || undefined,
} as const;
