import path from 'path';

import { getPort } from './server/core';

const DEFAULT_PORT = 3007;
const DEFAULT_COLLECTIONS_DIR = './decks';
const DEFAULT_YEAR_AI_MODEL = 'claude-opus-5-5';
const DEFAULT_YEAR_AI_LIMIT = 100;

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

const wholeNumberOr = (name: string, defaultValue: number): number => {
  const value = process.env[name]?.trim();

  if (!value) {
    return defaultValue;
  }

  if (/^\d+$/.test(value)) {
    return Number(value);
  }

  console.warn(`[music-party] ${name} "${value}" is not a whole number, using ${defaultValue}`);

  return defaultValue;
};

const hostKey = process.env.HOST_KEY || undefined;

const anthropicApiKeyOrIgnored = (): string | undefined => {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim() || undefined;

  if (apiKey && !hostKey) {
    console.warn(
      '[music-party] ANTHROPIC_API_KEY is ignored: set HOST_KEY too, because each question to Claude costs money',
    );

    return undefined;
  }

  return apiKey;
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
  hostKey,
  /** The Spotify app. Without both, production has no Spotify and needs `musicDir`. Elsewhere the app uses a fake speaker. */
  spotifyClientId: process.env.SPOTIFY_CLIENT_ID || undefined,
  spotifyClientSecret: process.env.SPOTIFY_CLIENT_SECRET || undefined,
  /**
   * Folder of the collection CSV files (`COLLECTIONS_DIR`, or the old name `DECKS_DIR`). Without both, `pnpm dev` uses
   * `DEV_COLLECTIONS_DIR` from `nodemon.json`: the sample Collection.
   */
  collectionsDir:
    process.env.COLLECTIONS_DIR || process.env.DECKS_DIR || process.env.DEV_COLLECTIONS_DIR || DEFAULT_COLLECTIONS_DIR,
  /** Folder with the Song files (`MUSIC_DIR`). Without it the `file` column of the Collections is ignored. */
  musicDir: process.env.MUSIC_DIR || undefined,
  /** Contact in the User-Agent of MusicBrainz requests (`MUSICBRAINZ_CONTACT`). */
  musicBrainzContact: process.env.MUSICBRAINZ_CONTACT || undefined,
  /**
   * `ANTHROPIC_API_KEY`: when set, the Year check asks Claude for a second opinion. Undefined without `hostKey`: only
   * the host may spend the money. A secret: never log it.
   */
  anthropicApiKey: anthropicApiKeyOrIgnored(),
  /** The Claude model of the Year check (`YEAR_CHECK_AI_MODEL`). */
  yearAiModel: process.env.YEAR_CHECK_AI_MODEL?.trim() || DEFAULT_YEAR_AI_MODEL,
  /** How many songs one run of the Year check asks Claude about (`YEAR_CHECK_AI_LIMIT`). 0: none. */
  yearAiLimit: wholeNumberOr('YEAR_CHECK_AI_LIMIT', DEFAULT_YEAR_AI_LIMIT),
} as const;
