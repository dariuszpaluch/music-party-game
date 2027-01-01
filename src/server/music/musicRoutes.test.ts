import type { JoinedPlayer } from '../../shared/game';
import type { MusicStatus } from '../../shared/music';
import { KvDocument, KvStore } from '../core';
import { NO_TV_GRACE_MS } from '../game/gameRuntime';
import { errorOf, startTestParty, type TestParty } from '../testing/testParty';
import { SONG_LENGTH_FALLBACK_MS } from './backgroundMusic';
import { createFakeMusic, type FakeMusic } from './fakeMusic';
import { MusicError } from './musicPlayer';

const TEST_TRACK_URI = 'spotify:track:1O0xeZrBDbq7HPREdmYUYK';

describe('music routes (host settings, fake speaker)', () => {
  let store: KvStore;
  let party: TestParty;
  let music: FakeMusic;
  let clock: number;
  let onLog: (line: string) => void = () => undefined;

  const start = async (options: { publicUrl?: string; loginOrigin?: string } = {}): Promise<void> => {
    party = await startTestParty({
      ...options,
      store,
      music,
      now: () => new Date(clock),
      log: (line) => onLog(line),
    });
  };

  const host = (path: string, method = 'GET', body?: unknown) =>
    fetch(`${party.url}${path}`, {
      method,
      redirect: 'manual',
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  // Node closes the stream of a response that nothing holds, and then the server sees no TV
  const tvStreams: Response[] = [];

  const openTv = async (signal?: AbortSignal): Promise<void> => {
    const stream = await fetch(`${party.url}/api/host/events`, { signal });
    tvStreams.push(stream);
    expect(stream.status).toBe(200);
  };

  const status = async (): Promise<MusicStatus> => (await host('/api/host/music')).json() as Promise<MusicStatus>;

  beforeEach(async () => {
    store = new KvStore(':memory:');
    clock = Date.now();
    music = createFakeMusic();
    await start();
  });
  afterEach(async () => {
    jest.useRealTimers();
    await party.stop();
    store.close();
  });

  it('says Spotify is not connected, with no devices', async () => {
    expect(await status()).toEqual({
      connected: false,
      canPlaySongFiles: false,
      isSpotifyNeeded: true,
      speaker: null,
      revealVolume: 50,
      quietVolume: 25,
      devices: [],
      problem: 'not-connected',
    });
  });

  it('marks the dev fake speaker, so the TV says "Spotify (fake)"; a real backend has no mark', async () => {
    expect((await status()).fake).toBeUndefined();
    await party.stop();
    music = { ...createFakeMusic(), fake: true };
    await start();

    expect((await status()).fake).toBe(true);
    await party.loginToSpotify();
    expect((await status()).fake).toBe(true);
  });

  it('connects after the login and lists the devices', async () => {
    await party.loginToSpotify();

    const after = await status();
    expect(after.connected).toBe(true);
    expect(after.problem).toBeNull();
    expect(after.devices.map((d) => d.name)).toEqual([
      'Sonos Salon',
      'Sonos Kuchnia',
      'Sonos Łazienka',
      'Sonos Garaż',
      'Echo Taras',
    ]);
  });

  it('goes back to the TV with spotify=failed on a callback with a wrong or a used state, and does not log in', async () => {
    const toSpotify = await host('/api/host/spotify/login');
    const state = new URL(toSpotify.headers.get('location')!).searchParams.get('state')!;

    const locationAfter = async (query: string) =>
      (await host(`/api/spotify/callback?${query}`)).headers.get('location');

    expect(await locationAfter('code=x&state=nope')).toBe('/admin?spotify=failed');
    expect(await locationAfter('code=x')).toBe('/admin?spotify=failed');
    expect((await status()).connected).toBe(false);
    expect(await locationAfter(`code=x&state=${state}`)).toBe('/admin');
    const completeLogin = jest.spyOn(music, 'completeLogin');
    expect(await locationAfter(`code=x&state=${state}`)).toBe('/admin?spotify=failed');
    expect(completeLogin).not.toHaveBeenCalled();
  });

  it('does not log in with a state older than 10 minutes', async () => {
    const state = new URL((await host('/api/host/spotify/login')).headers.get('location')!).searchParams.get('state')!;

    clock += 10 * 60 * 1000 + 1;

    const back = await host(`/api/spotify/callback?code=x&state=${state}`);
    expect(back.headers.get('location')).toBe('/admin?spotify=failed');
    expect((await status()).connected).toBe(false);
  });

  it('goes back to the TV with spotify=failed when Spotify refuses the login code', async () => {
    music.completeLogin = async () => {
      throw new MusicError('failed');
    };

    const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const toSpotify = await host('/api/host/spotify/login');
    const callback = new URL(toSpotify.headers.get('location')!);

    const back = await host(`${callback.pathname}${callback.search}`);

    error.mockRestore();
    expect(back.headers.get('location')).toBe('/admin?spotify=failed');
  });

  it("sends the host back to the login origin, not to the phones' address", async () => {
    await party.stop();
    await start({ publicUrl: 'http://192.168.0.10:3007', loginOrigin: 'http://127.0.0.1:3007' });
    music.requiresPublicUrl = true;

    const res = await host('/api/host/spotify/login');

    const back = new URL(res.headers.get('location')!);
    expect(`${back.origin}${back.pathname}`).toBe('http://127.0.0.1:3007/api/spotify/callback');
  });

  it('sends the host back to the public URL when there is no login origin', async () => {
    await party.stop();
    await start({ publicUrl: 'https://party.example.com' });
    music.requiresPublicUrl = true;

    const res = await host('/api/host/spotify/login');

    const back = new URL(res.headers.get('location')!);
    expect(`${back.origin}${back.pathname}`).toBe('https://party.example.com/api/spotify/callback');
  });

  it('refuses the login of a real backend without MUSIC_PARTY_PUBLIC_URL, with a reason for the screen', async () => {
    music.requiresPublicUrl = true;

    const res = await host('/api/host/spotify/login');

    expect(res.headers.get('location')).toBe('/admin?spotify=no-public-url');
  });

  it('goes back to the TV, still not connected, when the host denies the login', async () => {
    const state = new URL((await host('/api/host/spotify/login')).headers.get('location')!).searchParams.get('state')!;

    const back = await host(`/api/spotify/callback?error=access_denied&state=${state}`);

    expect(back.headers.get('location')).toBe('/admin');
    expect((await status()).connected).toBe(false);
  });

  describe('a login during a game', () => {
    const PLAYERS = { players: ['Kasia', 'Ola'] };
    const played = () => music.calls.filter(({ action }) => action === 'play');

    const songOfTheTurn = async (percent: number) => [
      { action: 'setVolume', deviceId: 'sonos-salon', percent },
      {
        action: 'play',
        deviceId: 'sonos-salon',
        trackUri: `spotify:track:${(await party.game()).table!.turn.card.songId}`,
        positionMs: 30_000,
      },
    ];

    const loseLoginInGame = async () => {
      await party.startGame(PLAYERS);
      music.loseLogin();
      await party.send('/api/host/game/replay-song');
      expect((await party.tvView()).problem).toBe('not-connected');
      music.calls.length = 0;
    };

    const callsWhenCount = async (count: number) => {
      for (let tries = 0; music.calls.length < count && tries < 100; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      return music.calls;
    };

    it('plays the song of the step again and clears the problem', async () => {
      await loseLoginInGame();

      await party.loginToSpotify();

      expect(await callsWhenCount(2)).toEqual(await songOfTheTurn(25));
      await party.send('/api/host/music/quiet-volume', { percent: 25 });
      expect((await party.tvView()).problem).toBeNull();
    });

    it('sends the host back to the TV before the song plays', async () => {
      await loseLoginInGame();
      let release = (): void => undefined;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const { devices } = music.player;

      music.player.devices = async () => {
        await gate;

        return devices();
      };

      await party.loginToSpotify();

      expect(music.calls).toEqual([]);
      release();
      expect(await callsWhenCount(2)).toEqual(await songOfTheTurn(25));
    });

    it('stays silent and paused in a paused game, and the song comes back with Resume', async () => {
      await loseLoginInGame();
      await party.send('/api/host/game/pause');

      await party.loginToSpotify();
      await party.send('/api/host/music/quiet-volume', { percent: 30 });

      expect(played()).toEqual([]);
      expect((await party.game()).table!.paused).toBe(true);
      music.calls.length = 0;

      await party.send('/api/host/game/resume');

      expect(music.calls).toEqual(await songOfTheTurn(30));
      expect((await party.tvView()).problem).toBeNull();
    });

    it('plays nothing after a callback that is not a finished login', async () => {
      await party.startGame(PLAYERS);
      const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const newState = async () =>
        new URL((await host('/api/host/spotify/login')).headers.get('location')!).searchParams.get('state')!;
      music.calls.length = 0;

      await host('/api/spotify/callback?code=x&state=nope');
      await host(`/api/spotify/callback?error=access_denied&state=${await newState()}`);

      music.completeLogin = async () => {
        throw new MusicError('failed');
      };

      await host(`/api/spotify/callback?code=x&state=${await newState()}`);
      await party.send('/api/host/music/quiet-volume', { percent: 30 });

      error.mockRestore();
      expect(played()).toEqual([]);
    });
  });

  it('remembers the picked speaker and the volume across a restart', async () => {
    await party.loginToSpotify();
    expect((await host('/api/host/music/speaker', 'POST', { deviceId: 'sonos-kuchnia' })).status).toBe(200);
    expect((await host('/api/host/music/reveal-volume', 'POST', { percent: 35 })).status).toBe(200);
    await party.stop();
    await start();

    expect(await status()).toMatchObject({ speaker: { id: 'sonos-kuchnia', name: 'Sonos Kuchnia' }, revealVolume: 35 });
  });

  it('reads the volumes saved under the old names', async () => {
    await store.put('music', { speaker: null, volume: 70, guessVolume: 15 });

    expect(await status()).toMatchObject({ revealVolume: 70, quietVolume: 15 });
  });

  it('refuses a speaker that is not in the list', async () => {
    await party.loginToSpotify();
    const res = await host('/api/host/music/speaker', 'POST', { deviceId: 'ghost' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'speaker-offline' });
  });

  it('plays the Background music at the Quiet volume when the host picks a speaker in the Lobby', async () => {
    await openTv();
    await party.loginToSpotify();

    await host('/api/host/music/speaker', 'POST', { deviceId: 'sonos-salon' });

    expect(music.calls).toEqual([
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 25 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: expect.stringMatching(/^spotify:track:/), positionMs: 0 },
    ]);
  });

  it('plays one song when the host picks a speaker while the start of the opened TV still runs', async () => {
    const { connected } = music;
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const tvStartRuns = new Promise<void>((resolve) => {
      music.connected = async () => {
        resolve();
        await gate;

        return connected();
      };
    });
    await openTv();
    await tvStartRuns;
    await party.loginToSpotify();

    const speakerChoice = host('/api/host/music/speaker', 'POST', { deviceId: 'sonos-salon' });

    while ((await status()).speaker === null) {
      await new Promise((resolve) => setImmediate(resolve));
    }

    release();
    await speakerChoice;

    expect(music.calls.map(({ action }) => action)).toEqual(['setVolume', 'play']);
  });

  describe('Background music without a host action', () => {
    const backgroundSong = [
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 25 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: expect.stringMatching(/^spotify:track:/), positionMs: 0 },
    ];
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    const speakerCallsWhenCount = async (count: number) => {
      for (let tries = 0; music.calls.length < count && tries < 100; tries++) {
        await wait(10);
      }

      return music.calls;
    };

    it('starts when the TV opens in the Lobby after a server start, not at the server start itself', async () => {
      await party.loginToSpotify();
      await host('/api/host/music/speaker', 'POST', { deviceId: 'sonos-salon' });
      await party.stop();
      music.calls.length = 0;
      await start();
      await wait(50);
      expect(music.calls).toEqual([]);

      const tv = new AbortController();
      await openTv(tv.signal);

      expect(await speakerCallsWhenCount(backgroundSong.length)).toEqual(backgroundSong);
      tv.abort();
    });

    describe('with no TV', () => {
      const pause = { action: 'pause', deviceId: 'sonos-salon' };
      const tick = () => new Promise((resolve) => setImmediate(resolve));

      const openTvUntilAbort = async (): Promise<AbortController> => {
        const tv = new AbortController();
        await openTv(tv.signal);

        return tv;
      };

      const tvClosed = (tv: AbortController): Promise<void> =>
        new Promise((resolve) => {
          onLog = (line) => {
            if (line.startsWith('TV left')) {
              resolve();
            }
          };

          tv.abort();
        });

      const afterFakeMs = async (ms: number): Promise<void> => {
        await jest.advanceTimersByTimeAsync(ms);
        await tick();
      };

      const useFakeTimers = () => jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });

      it('stops and pauses the speaker a while after the last TV closes, not at a reload', async () => {
        await party.loginToSpotify();
        await host('/api/host/music/speaker', 'POST', { deviceId: 'sonos-salon' });
        expect(music.calls).toEqual([]);
        const firstTv = await openTvUntilAbort();
        expect(await speakerCallsWhenCount(backgroundSong.length)).toEqual(backgroundSong);
        useFakeTimers();

        await tvClosed(firstTv);
        await afterFakeMs(NO_TV_GRACE_MS - 1);
        const reloadedTv = await openTvUntilAbort();
        await afterFakeMs(SONG_LENGTH_FALLBACK_MS - NO_TV_GRACE_MS);
        expect(music.calls).toEqual(backgroundSong);

        await tvClosed(reloadedTv);
        await afterFakeMs(NO_TV_GRACE_MS);
        expect(music.calls).toEqual([...backgroundSong, pause]);

        await afterFakeMs(SONG_LENGTH_FALLBACK_MS * 2);
        expect(music.calls).toEqual([...backgroundSong, pause]);
      });

      it('keeps the song of the Turn playing', async () => {
        const tv = await openTvUntilAbort();
        await party.loginToSpotify();
        await host('/api/host/music/speaker', 'POST', { deviceId: 'sonos-salon' });

        for (const name of ['Kasia', 'Ola']) {
          await party.join(name);
        }

        await host('/api/host/collections', 'POST', { code: 'fx-mixed', isChosen: true });
        expect((await party.start()).status).toBe(204);
        const atStart = music.calls.length;
        useFakeTimers();

        await tvClosed(tv);
        await afterFakeMs(NO_TV_GRACE_MS);

        expect(music.calls.slice(atStart)).toEqual([]);
      });
    });

    it('starts when the host chooses Collections after the speaker, and only once', async () => {
      await openTv();
      await party.loginToSpotify();
      await host('/api/host/collections', 'POST', { code: 'fx-oldies', isChosen: false });
      await host('/api/host/music/speaker', 'POST', { deviceId: 'sonos-salon' });
      expect(music.calls).toEqual([]);

      await host('/api/host/collections', 'POST', { code: 'fx-oldies', isChosen: true });
      await host('/api/host/collections', 'POST', { code: 'fx-mixed', isChosen: true });

      expect(music.calls).toEqual(backgroundSong);
    });
  });

  it('sets the speaker volume of the music that plays, and only values 0-100', async () => {
    await party.loginToSpotify();
    await host('/api/host/music/speaker', 'POST', { deviceId: 'sonos-salon' });
    music.calls.length = 0;

    await host('/api/host/music/reveal-volume', 'POST', { percent: 70 });
    await host('/api/host/music/quiet-volume', 'POST', { percent: 20 });
    await host('/api/host/music/test', 'POST');
    await host('/api/host/music/quiet-volume', 'POST', { percent: 15 });
    await host('/api/host/music/reveal-volume', 'POST', { percent: 60 });

    expect(music.calls).toEqual([
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 20 },
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 70 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: TEST_TRACK_URI, positionMs: 0 },
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 60 },
    ]);

    for (const percent of [-1, 101, 5.5, 'x']) {
      expect((await host('/api/host/music/reveal-volume', 'POST', { percent })).status).toBe(400);
    }
  });

  it('keeps the volume when no speaker is picked yet, without a call to Spotify', async () => {
    await party.loginToSpotify();
    await host('/api/host/music/reveal-volume', 'POST', { percent: 20 });

    expect((await status()).revealVolume).toBe(20);
    expect(music.calls).toEqual([]);
  });

  it('plays the test song from the start on the picked speaker, at the saved volume', async () => {
    await party.loginToSpotify();
    await host('/api/host/music/speaker', 'POST', { deviceId: 'sonos-salon' });
    await host('/api/host/music/reveal-volume', 'POST', { percent: 40 });
    music.calls.length = 0;

    expect((await host('/api/host/music/test', 'POST')).status).toBe(204);

    expect(music.calls).toEqual([
      { action: 'setVolume', deviceId: 'sonos-salon', percent: 40 },
      { action: 'play', deviceId: 'sonos-salon', trackUri: TEST_TRACK_URI, positionMs: 0 },
    ]);
  });

  it.each([
    ['before the login', undefined, 'not-connected'],
    ['without a speaker', 'login', 'no-speaker'],
    ['on a speaker that is asleep', 'sonos-lazienka', 'speaker-offline'],
    ['on a restricted speaker', 'garaz-locked', 'speaker-restricted'],
  ])('answers the test %s with %s', async (_name, setup, error) => {
    if (setup) {
      await party.loginToSpotify();
    }

    if (setup && setup !== 'login') {
      await host('/api/host/music/speaker', 'POST', { deviceId: setup });
    }

    const res = await host('/api/host/music/test', 'POST');

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error });
  });

  it('says a speaker without volume support cannot change the volume, but keeps the value and still plays', async () => {
    await party.loginToSpotify();
    await host('/api/host/music/speaker', 'POST', { deviceId: 'echo-taras' });
    music.calls.length = 0;

    const res = await host('/api/host/music/quiet-volume', 'POST', { percent: 30 });

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'no-volume' });
    expect((await status()).quietVolume).toBe(30);
    expect((await host('/api/host/music/test', 'POST')).status).toBe(204);
    expect(music.calls).toEqual([{ action: 'play', deviceId: 'echo-taras', trackUri: TEST_TRACK_URI, positionMs: 0 }]);
  });

  describe('the choice of another Speaker in a game', () => {
    const KUCHNIA = 'sonos-kuchnia';
    const send = (deviceId: string) => host('/api/host/music/speaker', 'POST', { deviceId });
    const pickSpeaker = async (deviceId: string): Promise<void> => expect((await send(deviceId)).status).toBe(200);
    const problem = async () => (await party.tvView()).problem;

    const callsAfter = async (change: () => Promise<unknown>) => {
      music.calls.length = 0;
      await change();

      return music.calls;
    };

    it('moves the song there at once, from where it is, at the volume of the step', async () => {
      const [kasia] = await party.startGame({ players: ['Kasia'] });

      expect(await callsAfter(() => pickSpeaker(KUCHNIA))).toEqual([
        { action: 'setVolume', deviceId: KUCHNIA, percent: 25 },
        { action: 'resume', deviceId: KUCHNIA },
      ]);

      await party.send('/api/player/answer', { position: 0 }, kasia);
      expect((await party.tvView()).table!.turn.step).toBe('revealed');

      expect(await callsAfter(() => pickSpeaker('sonos-salon'))).toEqual([
        { action: 'setVolume', deviceId: 'sonos-salon', percent: 50 },
        { action: 'resume', deviceId: 'sonos-salon' },
      ]);
    });

    it('sends nothing when the song plays on that Speaker already', async () => {
      await party.startGame({ players: ['Kasia'] });

      expect(await callsAfter(() => pickSpeaker('sonos-salon'))).toEqual([]);
    });

    it('stays silent in a Pause, and the song comes back on the new Speaker with Resume', async () => {
      await party.startGame({ players: ['Kasia'] });
      await party.send('/api/host/game/pause');

      expect(await callsAfter(() => pickSpeaker(KUCHNIA))).toEqual([]);
      expect(await callsAfter(() => party.send('/api/host/game/resume'))).toEqual([
        { action: 'setVolume', deviceId: KUCHNIA, percent: 25 },
        { action: 'resume', deviceId: KUCHNIA },
      ]);
    });

    it('says that a Speaker does not answer, keeps the choice, and plays the song on the next one', async () => {
      await party.startGame({ players: ['Kasia'] });

      expect(await errorOf(await send('sonos-lazienka'))).toEqual({ status: 409, error: 'speaker-offline' });
      expect(await problem()).toBe('speaker-offline');
      expect((await status()).speaker).toEqual({ id: 'sonos-lazienka', name: 'Sonos Łazienka' });

      const calls = await callsAfter(() => pickSpeaker(KUCHNIA));

      expect(calls.map(({ action, deviceId }) => [action, deviceId])).toEqual([
        ['setVolume', KUCHNIA],
        ['play', KUCHNIA],
      ]);
      expect(await problem()).toBeNull();
    });
  });

  describe('the music settings of the Phone host', () => {
    const PHONE_HOST = '/api/player/phone-host';
    const CHANGES = [
      ['/music/speaker', { deviceId: 'sonos-kuchnia' }],
      ['/music/reveal-volume', { percent: 80 }],
      ['/music/quiet-volume', { percent: 10 }],
    ] as const;
    const choosePhoneHost = (phoneHost: string | null) => party.send('/api/host/game/settings', { phoneHost });
    const readAs = (player?: JoinedPlayer) =>
      fetch(`${party.url}${PHONE_HOST}/music`, {
        headers: player ? { 'X-Player-Key': player.playerKey } : {},
      });

    const startWithPhoneHost = async (): Promise<{
      kasia: JoinedPlayer;
      ola: JoinedPlayer;
    }> => {
      const [kasia, ola] = await party.readyToStart({
        players: ['Kasia', 'Ola'],
      });
      await choosePhoneHost(kasia.playerId);

      return { kasia, ola };
    };

    it('reads the status, with no data about the account of Spotify', async () => {
      await party.stop();
      music = { ...createFakeMusic(), fake: true };
      await start();
      const { kasia } = await startWithPhoneHost();

      expect(await (await readAs(kasia)).json()).toEqual({
        connected: true,
        canPlaySongFiles: false,
        isSpotifyNeeded: true,
        speaker: { id: 'sonos-salon', name: 'Sonos Salon' },
        revealVolume: 50,
        quietVolume: 25,
        devices: await music.player.devices(),
        problem: null,
      });
    });

    it.each(['lobby', 'playing'])(
      'changes the Speaker and both volumes in the phase "%s", as the TV does',
      async (phase) => {
        const { kasia } = await startWithPhoneHost();

        if (phase === 'playing') {
          await party.start();
        }

        expect((await party.tvView()).phase).toBe(phase);

        for (const [path, body] of CHANGES) {
          expect((await party.send(`${PHONE_HOST}${path}`, body, kasia)).status).toBe(200);
        }

        expect(await status()).toMatchObject({
          speaker: { id: 'sonos-kuchnia', name: 'Sonos Kuchnia' },
          revealVolume: 80,
          quietVolume: 10,
        });
        expect(music.calls.at(-1)).toEqual({
          action: 'setVolume',
          deviceId: 'sonos-kuchnia',
          percent: 10,
        });
      },
    );

    it('says that the picked Speaker does not answer, and a Pause still stops the song on the old one', async () => {
      const { kasia } = await startWithPhoneHost();
      await party.start();

      const refused = await party.send(`${PHONE_HOST}/music/speaker`, { deviceId: 'sonos-lazienka' }, kasia);
      expect(await errorOf(refused)).toEqual({ status: 409, error: 'speaker-offline' });
      music.calls.length = 0;
      await party.send(`${PHONE_HOST}/game/pause`, {}, kasia);

      expect(music.calls).toEqual([{ action: 'pause', deviceId: 'sonos-salon' }]);
    });

    it('refuses the read and every change to any other Player key, before it reads the body', async () => {
      const { kasia, ola } = await startWithPhoneHost();
      const before = await status();
      const refused = { status: 400, error: 'not-phone-host' };

      const expectAllRefused = async (player?: JoinedPlayer): Promise<void> => {
        expect(await errorOf(await readAs(player))).toEqual(refused);

        for (const [path] of CHANGES) {
          const res = await party.send(`${PHONE_HOST}${path}`, { not: 'a valid body' }, player);
          expect({ path, ...(await errorOf(res)) }).toEqual({
            path,
            ...refused,
          });
        }
      };

      await expectAllRefused(ola);
      await expectAllRefused();
      await choosePhoneHost(null);
      await expectAllRefused(kasia);
      await choosePhoneHost(ola.playerId);
      await party.remove(`/api/host/players/${ola.playerId}`);
      await expectAllRefused(ola);
      expect(await status()).toEqual(before);
    });

    it.each(CHANGES)('refuses %s when the choice of the Phone host changes in flight', async (path, body) => {
      const { kasia } = await startWithPhoneHost();
      const before = await status();
      const readGame = KvDocument.prototype.get;
      jest.spyOn(KvDocument.prototype, 'get').mockImplementationOnce(async function (this: KvDocument<unknown>) {
        const stateBeforeTheChange = await readGame.call(this);
        await choosePhoneHost(null);

        return stateBeforeTheChange;
      });

      const res = await party.send(`${PHONE_HOST}${path}`, body, kasia);

      expect(await errorOf(res)).toEqual({
        status: 400,
        error: 'not-phone-host',
      });
      expect(await status()).toEqual(before);
    });
  });

  it('sends nothing about Spotify to a phone', async () => {
    await party.loginToSpotify();
    await host('/api/host/music/speaker', 'POST', { deviceId: 'sonos-salon' });
    const joinedPlayer = await party.join('Kasia');

    const view = await (
      await fetch(`${party.url}/api/player/view`, { headers: { 'X-Player-Key': joinedPlayer.playerKey } })
    ).text();

    expect(view).not.toMatch(/sonos|spotify|device/i);
  });
});
