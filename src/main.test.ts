import { once } from 'events';
import { mkdtempSync, rmSync } from 'fs';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import path from 'path';

jest.mock('dotenv/config', () => ({}));
jest.mock('music-metadata', () => ({}));

const KEYS = { SPOTIFY_CLIENT_ID: 'made-up-id', SPOTIFY_CLIENT_SECRET: 'made-up-secret' };
const NO_KEYS = { SPOTIFY_CLIENT_ID: '', SPOTIFY_CLIENT_SECRET: '' };
const LOGIN_URL = 'http://127.0.0.1:3007';

describe('the start of the server', () => {
  const savedEnv = { ...process.env };
  let dir: string;
  let stop: () => Promise<void>;

  /** Starts the app with `env` and gives where the Spotify login sends the host. */
  const loginTarget = async (env: Record<string, string>): Promise<string> => {
    Object.assign(process.env, {
      ALLOW_DATA_IN_CONTAINER: '1',
      DATA_DIR: dir,
      COLLECTIONS_DIR: dir,
      MUSIC_DIR: '',
      SENTRY_DSN: '',
      MUSIC_PARTY_PUBLIC_URL: '',
      MUSIC_PARTY_LOGIN_URL: LOGIN_URL,
      ...env,
    });
    let server: Server | undefined;
    jest.isolateModules(() => {
      const { createMusicParty } = require('./main') as typeof import('./main');
      const { stopApp } = require('./server/app') as typeof import('./server/app');
      const { closeAppStore } = require('./server/core/kv/appStore') as typeof import('./server/core/kv/appStore');
      const app = createMusicParty(undefined, () => undefined);
      const listening = app.listen(0, '127.0.0.1');
      server = listening;

      stop = async () => {
        stopApp(app);
        listening.closeAllConnections();
        await new Promise((resolve) => listening.close(resolve));
        closeAppStore();
      };
    });
    await once(server!, 'listening');
    const { port } = server!.address() as AddressInfo;
    const res = await fetch(`http://127.0.0.1:${port}/api/host/spotify/login`, { redirect: 'manual' });

    return res.headers.get('location') ?? '';
  };

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'server-start-'));
    stop = async () => undefined;
    ['info', 'warn'].forEach((level) => jest.spyOn(console, level as 'info').mockImplementation(() => undefined));
  });
  afterEach(async () => {
    await stop();
    process.env = { ...savedEnv };
    jest.restoreAllMocks();
    rmSync(dir, { recursive: true });
  });

  it('starts in production without the Spotify keys when MUSIC_DIR is set, with no fake Spotify', async () => {
    expect(await loginTarget({ NODE_ENV: 'production', ...NO_KEYS, MUSIC_DIR: dir })).toBe('/admin?spotify=no-keys');
  });

  it.each([
    ['both keys', NO_KEYS],
    ['one key', { ...KEYS, SPOTIFY_CLIENT_SECRET: '' }],
  ])('stops in production without %s and without MUSIC_DIR, and says what to set', async (_what, env) => {
    await expect(loginTarget({ NODE_ENV: 'production', ...env })).rejects.toThrow(
      'Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET, or set MUSIC_DIR to play only Song files',
    );
  });

  it('uses the real Spotify in production with the keys, also with MUSIC_DIR', async () => {
    expect(await loginTarget({ NODE_ENV: 'production', ...KEYS, MUSIC_DIR: dir })).toMatch(
      /^https:\/\/accounts\.spotify\.com\/authorize\?/,
    );
  });

  it('uses the fake Spotify outside production without the keys, also with MUSIC_DIR', async () => {
    expect(await loginTarget({ NODE_ENV: 'development', ...NO_KEYS, MUSIC_DIR: dir })).toMatch(
      `${LOGIN_URL}/api/spotify/callback?code=fake-code`,
    );
  });
});
