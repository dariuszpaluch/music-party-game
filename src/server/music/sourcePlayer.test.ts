import type { SongSources } from '../../shared/collections';
import type { MusicProblem } from '../../shared/music';
import { MusicError } from './musicPlayer';
import type { MusicSource } from './musicSource';
import { createSourcePlayer } from './sourcePlayer';

const FILE: SongSources = { file: 'made-up/title.mp3' };
const LINK: SongSources = { spotifyId: 'A' };
const BOTH: SongSources = { ...FILE, ...LINK };
const START = { positionMs: 30_000, volume: 25 };
const start = async () => START;
const nextLoopTurn = () => new Promise((resolve) => setImmediate(resolve));

describe('source player (fake Music sources)', () => {
  let calls: string[];
  let logged: jest.SpyInstance;

  type Failures = { beforeSound?: Error; afterStart?: Error; stopErrors?: Error[] };

  const fakeSource = (name: MusicSource['name'], failures: Failures = {}): MusicSource => ({
    name,
    has: ({ file, spotifyId }) => (name === 'file' ? file : spotifyId) !== undefined,
    play: async (_sources, getStart) => {
      if (failures.beforeSound) {
        throw failures.beforeSound;
      }

      const { positionMs, volume } = await getStart();
      calls.push(`${name}.play ${positionMs} ${volume}`);

      if (failures.afterStart) {
        throw failures.afterStart;
      }

      return 200_000;
    },
    stop: async () => {
      calls.push(`${name}.stop`);
      await nextLoopTurn();

      const error = failures.stopErrors?.shift();

      if (error) {
        throw error;
      }

      calls.push(`${name}.stopped`);
    },
    pause: async () => void calls.push(`${name}.pause`),
    resume: async (getPercent) => void calls.push(`${name}.resume ${await getPercent()}`),
    moveToSpeaker: async (getPercent) => void calls.push(`${name}.moveToSpeaker ${await getPercent()}`),
    seekBy: async (deltaMs) => void calls.push(`${name}.seekBy ${deltaMs}`),
    setVolume: async (getPercent) => void calls.push(`${name}.setVolume ${await getPercent()}`),
  });

  const problem = (code: MusicProblem) => new MusicError(code);

  /** A player that has already played both sources, so it knows that only the last one plays. */
  const playerAfter = async (last: SongSources, sources: MusicSource[]) => {
    const player = createSourcePlayer(sources);
    await player.play(last === LINK ? FILE : LINK, start);
    await player.play(last, start);
    calls.length = 0;

    return player;
  };

  beforeEach(() => {
    calls = [];
    logged = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => logged.mockRestore());

  it('plays only the first source of a Song that has both, and gives its song length', async () => {
    const player = await playerAfter(FILE, [fakeSource('file'), fakeSource('spotify')]);

    expect(await player.play(BOTH, start)).toBe(200_000);

    expect(calls).toEqual(['file.play 30000 25']);
    expect(logged).not.toHaveBeenCalled();
  });

  it('stops a source that failed after its start, then plays the next one', async () => {
    const failures: Failures = {};
    const player = await playerAfter(FILE, [fakeSource('file', failures), fakeSource('spotify')]);
    failures.afterStart = problem('failed');

    await player.play(BOTH, start);

    expect(calls).toEqual(['file.play 30000 25', 'file.stop', 'file.stopped', 'spotify.play 30000 25']);
  });

  it('stops the source of the last song before another source plays', async () => {
    const player = await playerAfter(LINK, [fakeSource('file'), fakeSource('spotify')]);

    await player.play(FILE, start);

    expect(calls).toEqual(['spotify.stop', 'spotify.stopped', 'file.play 30000 25']);
  });

  it('stops nothing when the same source plays twice in a row', async () => {
    const player = await playerAfter(LINK, [fakeSource('file'), fakeSource('spotify')]);

    await player.play(LINK, start);

    expect(calls).toEqual(['spotify.play 30000 25']);
  });

  it('tries the stop a second time', async () => {
    const failures: Failures = {};
    const player = await playerAfter(LINK, [fakeSource('file'), fakeSource('spotify', failures)]);
    failures.stopErrors = [problem('failed')];

    await player.play(FILE, start);

    expect(calls).toEqual(['spotify.stop', 'spotify.stop', 'spotify.stopped', 'file.play 30000 25']);
  });

  it('plays nothing after two failed stops, and tries the stop again at the next play', async () => {
    const failures: Failures = {};
    const player = await playerAfter(LINK, [fakeSource('file'), fakeSource('spotify', failures)]);
    failures.stopErrors = [problem('failed'), problem('failed')];

    await expect(player.play(BOTH, start)).rejects.toEqual(problem('source-not-stopped'));
    expect(calls).toEqual(['spotify.stop', 'spotify.stop']);

    await player.play(BOTH, start);
    expect(calls.slice(2)).toEqual(['spotify.stop', 'spotify.stopped', 'file.play 30000 25']);
  });

  it.each<[string, MusicProblem, MusicProblem, MusicProblem]>([
    ['song-unavailable when every source says it', 'song-unavailable', 'song-unavailable', 'song-unavailable'],
    ['the first problem in source order', 'sound-blocked', 'speaker-offline', 'sound-blocked'],
    ['the other problem when the first source has no such song', 'song-unavailable', 'no-speaker', 'no-speaker'],
    ['the other problem when the last source has no such song', 'no-screen', 'song-unavailable', 'no-screen'],
  ])('gives %s', async (_name, ofFile, ofSpotify, expected) => {
    const player = createSourcePlayer([
      fakeSource('file', { beforeSound: problem(ofFile) }),
      fakeSource('spotify', { beforeSound: problem(ofSpotify) }),
    ]);

    await expect(player.play(BOTH, start)).rejects.toEqual(problem(expected));
  });

  it('says song-unavailable for a Song that no source has', async () => {
    const player = createSourcePlayer([fakeSource('spotify')]);

    await expect(player.play(FILE, start)).rejects.toEqual(problem('song-unavailable'));
  });

  it('goes to the next source after an unexpected error, with one log line that does not name the Song', async () => {
    const failures: Failures = {};
    const player = await playerAfter(LINK, [fakeSource('file', failures), fakeSource('spotify')]);
    failures.beforeSound = new TypeError('cannot open made-up/title.mp3');

    await player.play(BOTH, start);

    expect(calls.slice(-1)).toEqual(['spotify.play 30000 25']);
    expect(logged.mock.calls).toEqual([['[music-party] music source file failed: TypeError']]);
  });

  it('gives failed for an unexpected error, because its text can hold the path of the Song file', async () => {
    const player = createSourcePlayer([
      fakeSource('file', { afterStart: new TypeError('cannot open made-up/title.mp3') }),
    ]);

    await expect(player.play(FILE, start)).rejects.toEqual(problem('failed'));

    expect(logged.mock.calls).toEqual([['[music-party] music source file failed: TypeError']]);
  });

  it('tries no other source when the caller no longer wants the song', async () => {
    const player = await playerAfter(FILE, [fakeSource('file'), fakeSource('spotify')]);
    const refusal = new Error('the game was paused');

    await expect(player.play(BOTH, () => Promise.reject(refusal))).rejects.toBe(refusal);

    expect(calls).toEqual([]);
  });

  it('sends pause, resume, seek and volume to the source that plays', async () => {
    const sources = [fakeSource('file'), fakeSource('spotify')];

    const command = async (last: SongSources) => {
      const player = await playerAfter(last, sources);
      await player.pause();
      await player.resume(async () => 25);
      await player.seekBy(15_000);
      await player.setVolume(async () => 40);

      return [...calls];
    };

    expect(await command(FILE)).toEqual(['file.pause', 'file.resume 25', 'file.seekBy 15000', 'file.setVolume 40']);
    expect(await command(LINK)).toEqual([
      'spotify.pause',
      'spotify.resume 25',
      'spotify.seekBy 15000',
      'spotify.setVolume 40',
    ]);
  });

  describe('after a server start', () => {
    it('sends a command to every source: a song from before the start may still play', async () => {
      const player = createSourcePlayer([fakeSource('file'), fakeSource('spotify')]);

      await player.pause();

      expect(calls).toEqual(['file.pause', 'spotify.pause']);
    });

    it('sends no command to a source that is stopped, also when no song could play', async () => {
      const player = createSourcePlayer([
        fakeSource('file', { beforeSound: problem('no-screen') }),
        fakeSource('spotify'),
      ]);
      await expect(player.play(FILE, start)).rejects.toEqual(problem('no-screen'));
      calls.length = 0;

      await player.setVolume(async () => 50);

      expect(calls).toEqual(['file.setVolume 50']);
    });

    it('tries one stop of Spotify, and plays the file also when the stop fails', async () => {
      const player = createSourcePlayer([
        fakeSource('file'),
        fakeSource('spotify', { stopErrors: [problem('failed')] }),
      ]);

      await player.play(FILE, start);
      await player.play(FILE, start);

      expect(calls).toEqual(['spotify.stop', 'file.play 30000 25', 'file.play 30000 25']);
    });

    it('does not count Spotify as started when it failed before any sound', async () => {
      const player = createSourcePlayer([
        fakeSource('file'),
        fakeSource('spotify', {
          beforeSound: problem('not-connected'),
          stopErrors: [problem('failed'), problem('failed')],
        }),
      ]);
      await expect(player.play(LINK, start)).rejects.toEqual(problem('not-connected'));
      calls.length = 0;

      await player.play(FILE, start);

      expect(calls).toEqual(['spotify.stop', 'file.play 30000 25']);
    });

    it('is strict with a Spotify that the app started', async () => {
      const player = createSourcePlayer([
        fakeSource('file'),
        fakeSource('spotify', { stopErrors: [problem('failed'), problem('failed')] }),
      ]);
      await player.play(LINK, start);

      await expect(player.play(FILE, start)).rejects.toEqual(problem('source-not-stopped'));
    });
  });
});
