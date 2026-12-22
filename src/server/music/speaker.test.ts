import { startTestParty, type TestParty } from '../testing/testParty';
import { createFakeMusic, type FakeCall, type FakeMusic } from './fakeMusic';
import { TEST_TRACK_URI } from './musicRoutes';

const SPOTIFY_ID = 'AAAAAAAAAAAAAAAAAAAAA1';
const PREVIEW = `/api/host/songs/${SPOTIFY_ID}/preview`;
const STOP_PREVIEW = '/api/host/songs/preview/stop';
const SPEAKER_TEST = '/api/host/music/test';
const CHOOSE_SPEAKER = '/api/host/music/speaker';
const deviceId = 'sonos-salon';
const TIME_TO_OVERTAKE_MS = 50;

const volume = (percent: number): FakeCall => ({ action: 'setVolume', deviceId, percent });
const play = (trackUri: string): FakeCall => ({ action: 'play', deviceId, trackUri, positionMs: 0 });
const randomSong: FakeCall = play(expect.stringMatching(/^spotify:track:/) as string);
const backgroundMusic = [volume(25), randomSong];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('speaker calls of the host, after the calls before them (slow fake speaker)', () => {
  let party: TestParty;
  let music: FakeMusic;
  let tv: Response;
  let slowPlay: { started: () => void; finished: Promise<void> } | undefined;

  const statusOf = async (route: string): Promise<number> => (await party.send(route)).status;

  const whileBackgroundMusicStarts = async <T>(requests: () => Promise<T>): Promise<T> => {
    let finish = (): void => undefined;
    const finished = new Promise<void>((resolve) => (finish = resolve));
    const started = new Promise<void>((resolve) => (slowPlay = { started: resolve, finished }));
    const speakerChoice = party.send(CHOOSE_SPEAKER, { deviceId });
    await started;
    const answers = requests();
    await wait(TIME_TO_OVERTAKE_MS);
    finish();
    await speakerChoice;

    return answers;
  };

  beforeEach(async () => {
    slowPlay = undefined;
    const fake = createFakeMusic();
    music = {
      ...fake,
      player: {
        ...fake.player,
        play: async (...args) => {
          const slow = slowPlay;
          slowPlay = undefined;
          slow?.started();
          await slow?.finished;

          return fake.player.play(...args);
        },
      },
    };
    party = await startTestParty({ music });
    tv = await fetch(`${party.url}/api/host/events`);
    await party.loginToSpotify();
  });
  afterEach(async () => {
    await party.stop();
    await tv.text().catch(() => undefined);
  });

  it.each([
    ['a preview', PREVIEW, `spotify:track:${SPOTIFY_ID}`],
    ['the speaker test', SPEAKER_TEST, TEST_TRACK_URI],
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
    const answers = await whileBackgroundMusicStarts(() =>
      Promise.all([party.send('/api/host/songs/CCCCCCCCCCCCCCCCCCCCC1/preview'), statusOf(PREVIEW)]).then(
        async ([failed, next]) => [failed.status, await failed.json(), next],
      ),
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
});
