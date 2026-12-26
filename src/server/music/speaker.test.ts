import { startedGame } from '../testing/gameFixtures';
import { errorOf, startTestParty, type TestParty } from '../testing/testParty';
import { SONG_LENGTH_FALLBACK_MS } from './backgroundMusic';
import { createFakeMusic, type FakeCall, type FakeMusic } from './fakeMusic';
import { TEST_SONG } from './musicRoutes';
import * as speakerModule from './speaker';

const SPOTIFY_ID = 'AAAAAAAAAAAAAAAAAAAAA1';
const PREVIEW = `/api/host/songs/${SPOTIFY_ID}/preview`;
const STOP_PREVIEW = '/api/host/songs/preview/stop';
const SPEAKER_TEST = '/api/host/music/test';
const CHOOSE_SPEAKER = '/api/host/music/speaker';
const QUIET_VOLUME = '/api/host/music/quiet-volume';
const REVEAL_VOLUME = '/api/host/music/reveal-volume';
const START_GAME = '/api/host/game/start';
const deviceId = 'sonos-salon';

const volume = (percent: number): FakeCall => ({ action: 'setVolume', deviceId, percent });
const play = (trackUri: string): FakeCall => ({ action: 'play', deviceId, trackUri, positionMs: 0 });
const randomSong: FakeCall = play(expect.stringMatching(/^spotify:track:/) as string);
const backgroundMusic = [volume(25), randomSong];
const nextLoopTurn = () => new Promise((resolve) => setImmediate(resolve));
const { createSpeaker } = speakerModule;

describe('speaker calls of the host, after the calls before them (slow fake speaker)', () => {
  let party: TestParty;
  let music: FakeMusic;
  let tv: Response;
  let slowPlay: { started: () => void; finished: Promise<void> } | undefined;
  let onPlayed: () => void;
  let queuedMethods: jest.SpyInstance[];

  const statusOf = async (route: string, body?: unknown): Promise<number> => (await party.send(route, body)).status;

  const callsOf = async (requests: () => Promise<unknown>): Promise<FakeCall[]> => {
    const before = music.calls.length;
    await requests();

    return music.calls.slice(before);
  };

  const moveBothSliders = async (): Promise<void> => {
    await party.send(QUIET_VOLUME, { percent: 15 });
    await party.send(REVEAL_VOLUME, { percent: 60 });
  };

  const untilSpeakerGets = async (calls: number): Promise<void> => {
    while (queuedMethods.flatMap(({ mock }) => mock.calls).length < calls) {
      await nextLoopTurn();
    }

    await nextLoopTurn();
  };

  const whileBackgroundMusicStarts = async <T>(requests: () => Promise<T>, calls = 1): Promise<T> => {
    let finish = (): void => undefined;
    const finished = new Promise<void>((resolve) => (finish = resolve));
    const started = new Promise<void>((resolve) => (slowPlay = { started: resolve, finished }));
    const speakerChoice = party.send(CHOOSE_SPEAKER, { deviceId });
    await started;
    const answers = requests();
    await untilSpeakerGets(calls);
    finish();
    await speakerChoice;

    return answers;
  };

  beforeEach(async () => {
    slowPlay = undefined;
    onPlayed = () => undefined;
    const fake = createFakeMusic();
    let refuseTvStart = (): void => undefined;
    const tvStartRefused = new Promise<void>((resolve) => (refuseTvStart = resolve));
    music = {
      ...fake,
      connected: async () => {
        const isConnected = await fake.connected();
        refuseTvStart();

        return isConnected;
      },
      player: {
        ...fake.player,
        play: async (...args) => {
          const slow = slowPlay;
          slowPlay = undefined;
          slow?.started();
          await slow?.finished;

          return fake.player.play(...args).finally(() => onPlayed());
        },
      },
    };
    jest.spyOn(speakerModule, 'createSpeaker').mockImplementation((options) => {
      const speaker = createSpeaker(options);
      queuedMethods = [
        jest.spyOn(speaker, 'changeVolume'),
        jest.spyOn(speaker, 'playTurnMusic'),
        jest.spyOn(speaker, 'playOverBackground'),
        jest.spyOn(speaker, 'returnToBackground'),
      ];

      return speaker;
    });
    party = await startTestParty({ music });
    tv = await fetch(`${party.url}/api/host/events`);
    await tvStartRefused;
    await party.loginToSpotify();
    queuedMethods.forEach((method) => method.mockClear());
  });
  afterEach(async () => {
    await party.stop();
    await tv.text().catch(() => undefined);
  });

  it.each([
    ['a preview', PREVIEW, `spotify:track:${SPOTIFY_ID}`],
    ['the speaker test', SPEAKER_TEST, `spotify:track:${TEST_SONG.spotifyId}`],
  ])(
    'plays %s after the Background music call that still runs, at the Reveal volume',
    async (_name, route, trackUri) => {
      expect(await whileBackgroundMusicStarts(() => statusOf(route))).toBe(204);

      expect(music.calls).toEqual([...backgroundMusic, volume(50), play(trackUri)]);
    },
  );

  it('stops a preview after the Background music call that still runs, and the Background music comes back', async () => {
    expect(await whileBackgroundMusicStarts(() => statusOf(STOP_PREVIEW))).toBe(204);

    expect(music.calls).toEqual([...backgroundMusic, { action: 'pause', deviceId }, ...backgroundMusic]);
  });

  it('plays the next preview after a preview that failed', async () => {
    const answers = await whileBackgroundMusicStarts(
      () =>
        Promise.all([party.send('/api/host/songs/CCCCCCCCCCCCCCCCCCCCC1/preview'), statusOf(PREVIEW)]).then(
          async ([failed, next]) => [failed.status, await failed.json(), next],
        ),
      2,
    );

    expect(answers).toEqual([409, { error: 'song-unavailable' }, 204]);
    expect(music.calls.at(-1)).toEqual(play(`spotify:track:${SPOTIFY_ID}`));
  });

  it('plays a preview on a speaker with no volume control', async () => {
    await party.send(CHOOSE_SPEAKER, { deviceId: 'echo-taras' });
    music.calls.length = 0;

    expect(await statusOf(PREVIEW)).toBe(204);

    expect(music.calls).toEqual([{ ...play(`spotify:track:${SPOTIFY_ID}`), deviceId: 'echo-taras' }]);
  });

  it('moves the volume after the Background music call that still runs', async () => {
    expect(await whileBackgroundMusicStarts(() => statusOf(QUIET_VOLUME, { percent: 40 }))).toBe(200);

    expect(music.calls).toEqual([...backgroundMusic, volume(40)]);
  });

  it('refuses a preview that waits while the host starts the game, and plays only the song of the Turn', async () => {
    await party.join('Kasia');

    const [preview, start] = await whileBackgroundMusicStarts(async () => {
      const waitingPreview = party.send(PREVIEW);
      await untilSpeakerGets(1);

      return Promise.all([waitingPreview, party.send(START_GAME)]);
    }, 2);

    expect(await errorOf(preview)).toEqual({ status: 400, error: 'already-started' });
    expect(start.status).toBe(204);
    const { songId } = startedGame(await party.game()).table.turn.card;
    expect(music.calls).toEqual([
      ...backgroundMusic,
      volume(25),
      { ...play(`spotify:track:${songId}`), positionMs: 30_000 },
    ]);
  });

  it('refuses the speaker test while a game runs, also in a Pause, so "Wznów" resumes the song of the Turn', async () => {
    await party.startGame({ players: ['Kasia'] });
    await party.send('/api/host/game/pause');
    music.calls.length = 0;

    expect(await errorOf(await party.send(SPEAKER_TEST))).toEqual({ status: 400, error: 'already-started' });
    await party.send('/api/host/game/resume');

    expect(music.calls).toEqual([{ action: 'resume', deviceId: 'sonos-salon' }]);
  });

  describe('the volume that plays now', () => {
    beforeEach(() => party.send(CHOOSE_SPEAKER, { deviceId }));

    it('is the Quiet volume during the Background music', async () => {
      expect(await callsOf(moveBothSliders)).toEqual([volume(15)]);
    });

    it.each([
      ['a preview', PREVIEW],
      ['the speaker test', SPEAKER_TEST],
    ])('is the Reveal volume during %s', async (_name, route) => {
      await party.send(route);

      expect(await callsOf(moveBothSliders)).toEqual([volume(60)]);
    });

    it('is the Quiet volume during the song of a Turn', async () => {
      await party.startGame({ players: ['Kasia'] });

      expect(await callsOf(moveBothSliders)).toEqual([volume(15)]);
    });

    it('is the Quiet volume again after a game', async () => {
      await party.startGame({ players: ['Kasia'] });
      await party.send('/api/host/game/end-game');

      expect(await callsOf(moveBothSliders)).toEqual([volume(15)]);
    });
  });

  describe('Background music and an offline speaker', () => {
    beforeEach(() => {
      jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it.each([
      ['a preview', PREVIEW],
      ['the speaker test', SPEAKER_TEST],
    ])('plays the next random song after %s that found the speaker offline', async (_name, route) => {
      await party.send(CHOOSE_SPEAKER, { deviceId });
      const { devices } = music.player;
      music.player.devices = async () => [];
      expect(await errorOf(await party.send(route))).toEqual({ status: 409, error: 'speaker-offline' });
      music.player.devices = devices;
      expect(music.calls).toEqual(backgroundMusic);

      const nextSongPlayed = new Promise<void>((resolve) => (onPlayed = resolve));
      await jest.advanceTimersByTimeAsync(SONG_LENGTH_FALLBACK_MS);
      await nextSongPlayed;

      expect(music.calls).toEqual([...backgroundMusic, ...backgroundMusic]);
    });
  });
});
