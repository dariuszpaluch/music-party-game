import { KvStore } from '../core';
import { MusicError } from './musicPlayer';
import { createSpotifyMusic } from './spotifyMusic';

type Call = { method: string; url: string; headers: Record<string, string>; body?: string };

describe('Spotify music adapter', () => {
  let store: KvStore;
  let calls: Call[];
  let clock: number;
  let answers: Array<{ status: number; json?: unknown; headers?: Record<string, string> }>;
  let waits: number[];

  const fakeFetch: typeof fetch = async (input, init) => {
    calls.push({
      method: init?.method ?? 'GET',
      url: String(input),
      headers: init?.headers as Record<string, string>,
      body: init?.body as string | undefined,
    });
    const { status, json, headers } = answers.shift() ?? { status: 204 };

    return new Response(json === undefined ? null : JSON.stringify(json), { status, headers });
  };

  const build = (fetchFn: typeof fetch = fakeFetch, timeoutMs?: number) =>
    createSpotifyMusic({
      store,
      clientId: 'cid',
      clientSecret: 'secret',
      fetchFn,
      now: () => clock,
      sleep: async (ms) => void waits.push(ms),
      timeoutMs,
    });
  const TOKEN = { access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600 };

  beforeEach(() => {
    store = new KvStore(':memory:');
    calls = [];
    clock = 1_000_000;
    answers = [];
    waits = [];
  });
  afterEach(() => store.close());

  it('builds the login address with the scopes, the state and the redirect', () => {
    const url = new URL(build().loginUrl('abc', 'https://x.test/api/spotify/callback'));

    expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code',
      client_id: 'cid',
      scope: 'user-read-playback-state user-modify-playback-state',
      redirect_uri: 'https://x.test/api/spotify/callback',
      state: 'abc',
    });
  });

  it('is not connected until the login code is exchanged, then keeps the tokens in the store', async () => {
    const music = build();
    expect(await music.connected()).toBe(false);
    answers = [{ status: 200, json: TOKEN }];

    await music.completeLogin('the-code', 'https://x.test/cb');

    expect(calls[0].url).toBe('https://accounts.spotify.com/api/token');
    expect(calls[0].headers.Authorization).toBe(`Basic ${Buffer.from('cid:secret').toString('base64')}`);
    expect(calls[0].body).toBe('grant_type=authorization_code&code=the-code&redirect_uri=https%3A%2F%2Fx.test%2Fcb');
    expect(await music.connected()).toBe(true);
    expect(await build().connected()).toBe(true);
  });

  it('says at once that the login is missing when card data needs it', async () => {
    await expect(build().track('abc')).rejects.toEqual(new MusicError('not-connected'));
    expect(waits).toEqual([]);
  });

  it('refuses a player call before the login', async () => {
    await expect(build().player.devices()).rejects.toEqual(new MusicError('not-connected'));
    expect(calls).toEqual([]);
  });

  describe('after the login', () => {
    let music: ReturnType<typeof build>;
    beforeEach(async () => {
      music = build();
      answers = [{ status: 200, json: TOKEN }];
      await music.completeLogin('c', 'r');
      calls = [];
    });

    it('gets the card data of a track: the name, every artist and the year of the album release date', async () => {
      answers = [
        {
          status: 200,
          json: {
            name: 'Whole of the Moon',
            artists: [{ name: 'The Waterboys' }, { name: 'Guest' }],
            album: { release_date: '1985-09-16', images: [] },
            is_playable: true,
          },
        },
      ];
      expect(await music.track('abc')).toEqual({
        title: 'Whole of the Moon',
        artist: 'The Waterboys, Guest',
        year: 1985,
      });
      expect(calls[0].url).toBe('https://api.spotify.com/v1/tracks/abc?market=from_token');
    });

    it('gives no card data for a track Spotify cannot play or an unknown one', async () => {
      const track = { name: 'X', artists: [{ name: 'Y' }], album: { release_date: '1985' } };
      answers = [{ status: 200, json: { ...track, is_playable: false } }];
      expect(await music.track('abc')).toBeNull();
      answers = [{ status: 404 }];
      expect(await music.track('abc')).toBeNull();
      answers = [{ status: 200, json: { name: 'X' } }];
      expect(await music.track('abc')).toBeNull();
      answers = [{ status: 200, json: { ...track, album: { release_date: '0000' } } }];
      expect(await music.track('abc')).toBeNull();
    });

    describe('card data under a rate limit or a failing Spotify', () => {
      const track = { name: 'X', artists: [{ name: 'Y' }], album: { release_date: '1985' } };
      const card = { title: 'X', artist: 'Y', year: 1985 };

      it('waits for Retry-After (at most a few seconds) after a 429 and asks once more', async () => {
        answers = [
          { status: 429, headers: { 'Retry-After': '2' } },
          { status: 200, json: track },
        ];
        expect(await music.track('abc')).toEqual(card);
        answers = [
          { status: 429, headers: { 'Retry-After': '120' } },
          { status: 200, json: track },
        ];
        expect(await music.track('abc')).toEqual(card);
        expect(waits).toEqual([2000, 3000]);
      });

      it('asks once more after a 5xx or a network error', async () => {
        answers = [{ status: 503 }, { status: 200, json: track }];
        expect(await music.track('abc')).toEqual(card);
        let failed = false;

        const flaky: typeof fetch = async (...args) => {
          if (failed) {
            return fakeFetch(...args);
          }

          failed = true;

          throw new TypeError('fetch failed');
        };

        answers = [{ status: 200, json: track }];
        expect(await build(flaky).track('abc')).toEqual(card);
      });

      it('throws "failed" after a second failure (not "unplayable"), and does not ask again for a 404', async () => {
        answers = [{ status: 429 }, { status: 429 }];
        await expect(music.track('abc')).rejects.toEqual(new MusicError('failed'));
        answers = [{ status: 500 }, { status: 502 }];
        await expect(music.track('abc')).rejects.toEqual(new MusicError('failed'));
        answers = [{ status: 400 }];
        await expect(music.track('abc')).rejects.toEqual(new MusicError('failed'));
        calls = [];
        answers = [{ status: 404 }];
        expect(await music.track('abc')).toBeNull();
        expect(calls).toHaveLength(1);
      });

      it('gives up on a Spotify that never answers, so a start does not hang', async () => {
        const hanging: typeof fetch = (_url, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('timeout', 'TimeoutError')));
          });
        const slow = build(hanging, 1);
        await expect(slow.track('abc')).rejects.toEqual(new MusicError('failed'));
        await expect(slow.player.devices()).rejects.toEqual(new MusicError('failed'));
      });
    });

    it('lists the devices with the access token', async () => {
      answers = [
        {
          status: 200,
          json: {
            devices: [
              { id: 'd1', name: 'Sonos Salon', is_restricted: false, supports_volume: true, volume_percent: 30 },
              { id: 'd2', name: 'Echo', is_restricted: true, supports_volume: false, volume_percent: 0 },
            ],
          },
        },
      ];

      expect(await music.player.devices()).toEqual([
        { id: 'd1', name: 'Sonos Salon', restricted: false, supportsVolume: true },
        { id: 'd2', name: 'Echo', restricted: true, supportsVolume: false },
      ]);
      expect(calls[0].url).toBe('https://api.spotify.com/v1/me/player/devices');
      expect(calls[0].headers.Authorization).toBe('Bearer access-1');
    });

    it('plays a track from the start on the device, sets the volume, pauses and resumes', async () => {
      answers = [{ status: 204 }, { status: 200, json: { duration_ms: 225_000 } }];
      expect(await music.player.play('spotify:track:abc', 'd1')).toBe(225_000);
      await music.player.setVolume(40, 'd1');
      await music.player.pause('d1');
      await music.player.resume('d1');

      expect(calls.map(({ method, url, body }) => [method, url, body])).toEqual([
        [
          'PUT',
          'https://api.spotify.com/v1/me/player/play?device_id=d1',
          JSON.stringify({ uris: ['spotify:track:abc'], position_ms: 0 }),
        ],
        ['GET', 'https://api.spotify.com/v1/tracks/abc?market=from_token', undefined],
        ['PUT', 'https://api.spotify.com/v1/me/player/volume?volume_percent=40&device_id=d1', undefined],
        ['PUT', 'https://api.spotify.com/v1/me/player/pause?device_id=d1', undefined],
        ['PUT', 'https://api.spotify.com/v1/me/player/play?device_id=d1', undefined],
      ]);
    });

    it('plays without a length when the track request fails or has none', async () => {
      answers = [{ status: 204 }, { status: 500 }];
      expect(await music.player.play('spotify:track:abc', 'd1')).toBeNull();
      answers = [{ status: 204 }, { status: 200, json: { is_playable: true } }];
      expect(await music.player.play('spotify:track:abc', 'd1')).toBeNull();
    });

    it('seeks forward from the position Spotify reports, never past the end of the track', async () => {
      answers = [{ status: 200, json: { progress_ms: 20_000, item: { duration_ms: 200_000 } } }, { status: 204 }];
      await music.player.seekBy(15_000, 'd1');
      answers = [{ status: 200, json: { progress_ms: 190_000, item: { duration_ms: 200_000 } } }, { status: 204 }];
      await music.player.seekBy(15_000, 'd1');

      expect(calls.map(({ method, url }) => [method, url])).toEqual([
        ['GET', 'https://api.spotify.com/v1/me/player'],
        ['PUT', 'https://api.spotify.com/v1/me/player/seek?position_ms=35000&device_id=d1'],
        ['GET', 'https://api.spotify.com/v1/me/player'],
        ['PUT', 'https://api.spotify.com/v1/me/player/seek?position_ms=199000&device_id=d1'],
      ]);
    });

    it('says the speaker is offline when nothing plays (no playback state to seek in)', async () => {
      answers = [{ status: 204 }];
      await expect(music.player.seekBy(15_000, 'd1')).rejects.toEqual(new MusicError('speaker-offline'));
    });

    it('tells on which device Spotify plays, and null when it plays nowhere', async () => {
      answers = [
        { status: 200, json: { device: { id: 'd1' }, is_playing: true } },
        { status: 200, json: { device: { id: null }, is_playing: false } },
        { status: 204 },
      ];

      expect([await music.player.playback(), await music.player.playback(), await music.player.playback()]).toEqual([
        { deviceId: 'd1', isPlaying: true },
        { deviceId: null, isPlaying: false },
        null,
      ]);
      expect(calls[0]).toMatchObject({ method: 'GET', url: 'https://api.spotify.com/v1/me/player' });
    });

    it('says the track is unavailable when the play fails and Spotify cannot play that track', async () => {
      answers = [{ status: 404 }, { status: 404 }];
      await expect(music.player.play('spotify:track:gone', 'd1')).rejects.toEqual(new MusicError('song-unavailable'));
      expect(calls[1].url).toBe('https://api.spotify.com/v1/tracks/gone?market=from_token');

      answers = [
        { status: 403, json: { error: { reason: 'UNKNOWN' } } },
        { status: 200, json: { is_playable: false } },
      ];
      await expect(music.player.play('spotify:track:blocked', 'd1')).rejects.toEqual(
        new MusicError('song-unavailable'),
      );
    });

    it('keeps the speaker problem when the track itself is fine', async () => {
      answers = [{ status: 404 }, { status: 200, json: { is_playable: true } }];
      await expect(music.player.play('spotify:track:ok', 'd1')).rejects.toEqual(new MusicError('speaker-offline'));

      answers = [{ status: 403, json: { error: { reason: 'UNKNOWN' } } }, { status: 403 }];
      await expect(music.player.play('spotify:track:ok', 'd1')).rejects.toEqual(new MusicError('speaker-restricted'));
    });

    it('refreshes the token before it expires and keeps the old refresh token when none comes back', async () => {
      clock += 3600 * 1000 - 30_000;
      answers = [{ status: 200, json: { access_token: 'access-2', expires_in: 3600 } }];

      await music.player.pause('d1');

      expect(calls[0].body).toBe('grant_type=refresh_token&refresh_token=refresh-1');
      expect(calls[1].headers.Authorization).toBe('Bearer access-2');
    });

    it('does one refresh for calls that run at the same time', async () => {
      clock += 3600 * 1000;
      answers = [{ status: 200, json: { access_token: 'access-2', expires_in: 3600 } }];

      await Promise.all([music.player.pause('d1'), music.player.pause('d1'), music.player.resume('d1')]);

      const tokenCalls = calls.filter((call) => call.url === 'https://accounts.spotify.com/api/token');
      expect(tokenCalls).toHaveLength(1);
      expect(calls.filter((call) => call.url !== tokenCalls[0].url).map((call) => call.headers.Authorization)).toEqual([
        'Bearer access-2',
        'Bearer access-2',
        'Bearer access-2',
      ]);
    });

    it('refreshes once and retries when Spotify answers 401', async () => {
      answers = [{ status: 401 }, { status: 200, json: { access_token: 'access-3', expires_in: 3600 } }];

      await music.player.pause('d1');

      expect(calls.map((call) => call.url)).toEqual([
        'https://api.spotify.com/v1/me/player/pause?device_id=d1',
        'https://accounts.spotify.com/api/token',
        'https://api.spotify.com/v1/me/player/pause?device_id=d1',
      ]);
      expect(calls[2].headers.Authorization).toBe('Bearer access-3');
    });

    it('says the token is invalid when the refresh is refused or 401 stays', async () => {
      answers = [{ status: 401 }, { status: 400, json: { error: 'invalid_grant' } }];
      await expect(music.player.pause('d1')).rejects.toEqual(new MusicError('token-invalid'));

      answers = [{ status: 401 }, { status: 200, json: { access_token: 'a', expires_in: 3600 } }, { status: 401 }];
      await expect(music.player.pause('d1')).rejects.toEqual(new MusicError('token-invalid'));
    });

    it('says Premium is needed when Spotify gives that reason with a 403', async () => {
      answers = [{ status: 403, json: { error: { status: 403, message: 'x', reason: 'PREMIUM_REQUIRED' } } }];
      await expect(music.player.pause('d1')).rejects.toEqual(new MusicError('premium-required'));

      answers = [{ status: 403, json: { error: { status: 403, message: 'x', reason: 'UNKNOWN' } } }];
      await expect(music.player.pause('d1')).rejects.toEqual(new MusicError('speaker-restricted'));
    });

    it('says failed, not a crash, when Spotify is unreachable or answers a wrong shape', async () => {
      const unreachable = createSpotifyMusic({
        store,
        clientId: 'cid',
        clientSecret: 'secret',
        fetchFn: async () => {
          throw new TypeError('fetch failed');
        },
        now: () => clock,
      });
      await expect(unreachable.player.pause('d1')).rejects.toEqual(new MusicError('failed'));
      await expect(unreachable.completeLogin('c', 'r')).rejects.toEqual(new MusicError('failed'));

      answers = [{ status: 200, json: { devices: 'nope' } }];
      await expect(music.player.devices()).rejects.toEqual(new MusicError('failed'));
      answers = [{ status: 401 }, { status: 200, json: { unexpected: true } }];
      await expect(music.player.pause('d1')).rejects.toEqual(new MusicError('failed'));
    });

    it.each([
      [403, 'speaker-restricted'],
      [404, 'speaker-offline'],
      [429, 'rate-limited'],
      [500, 'failed'],
    ])('maps Spotify %i to %s', async (status, code) => {
      answers = [{ status }];
      await expect(music.player.play('spotify:track:abc', 'd1')).rejects.toEqual(new MusicError(code as never));
    });
  });
});
