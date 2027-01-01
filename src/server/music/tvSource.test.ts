import type { SongFilePlay, SongFileResult } from '../../shared/music';
import { createTvSource } from './tvSource';

const FILE = { file: 'made-up/title.mp3' };
const PATH = '/music/made-up/title.mp3';
const START = { positionMs: 30_000, volume: 25 };
const start = async () => START;
const PLAYING: SongFileResult = { result: 'playing', durationMs: 200_000 };
const FAILED: SongFileResult = { result: 'failed' };
const BLOCKED: SongFileResult = { result: 'blocked' };

describe('TV source (fake time, fake TV pages)', () => {
  let openTvs: string[];
  let onDisk: string | null;
  let sent: (SongFilePlay | null)[];

  const createSource = () => {
    const source = createTvSource({
      findFile: async () => onDisk,
      openTvs: () => openTvs,
      onChange: () => sent.push(source.current()),
    });

    return source;
  };

  type Source = ReturnType<typeof createSource>;

  /** Starts a play and returns when the TV pages have it. `played` never rejects. */
  const startPlay = async (source: Source, getStart = start) => {
    const played = source.play(FILE, getStart).catch((error: Error) => error.message);
    await jest.advanceTimersByTimeAsync(0);

    return { played, playId: source.current()?.playId ?? 'none' };
  };

  const playOn = async (source: Source, report = PLAYING): Promise<string> => {
    const { played, playId } = await startPlay(source);
    source.report(playId, { tvId: 'tv-1', ...report });
    await played;

    return playId;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    openTvs = ['tv-1'];
    onDisk = PATH;
    sent = [];
  });
  afterEach(() => jest.useRealTimers());

  it('has only the Songs with a file', () => {
    const source = createSource();

    expect([source.has(FILE), source.has({ spotifyId: 'A' })]).toEqual([true, false]);
  });

  it('sends the song to the TVs at the Song start and the volume, and gives its length when a TV plays', async () => {
    const source = createSource();
    const { played, playId } = await startPlay(source);

    expect(sent).toEqual([
      {
        playId: expect.stringMatching(/^[0-9a-f-]{36}$/),
        ...START,
        isPaused: false,
        hasEnded: false,
      },
    ]);
    expect(source.audioPath(playId)).toBe(PATH);

    source.report(playId, { tvId: 'tv-1', ...PLAYING });
    expect(await played).toBe(200_000);
  });

  it('gives a new playId to each play', async () => {
    const source = createSource();

    expect(await playOn(source)).not.toBe(await playOn(source));
  });

  it.each([
    ['no-screen', 'no TV is open', [], PATH],
    ['song-unavailable', 'the file is missing', ['tv-1'], null],
  ])('says %s at once when %s, and starts nothing', async (problem, _why, tvs, found) => {
    openTvs = tvs;
    onDisk = found;
    const getStart = jest.fn(start);

    expect(await (await startPlay(createSource(), getStart)).played).toBe(problem);
    expect(getStart).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });

  it('passes on the error of getStart and leaves the last song as it is', async () => {
    const source = createSource();
    const playId = await playOn(source);

    expect(await (await startPlay(source, () => Promise.reject(new Error('paused')))).played).toBe('paused');
    expect(source.current()?.playId).toBe(playId);
  });

  it('plays when one TV failed and another one plays', async () => {
    openTvs = ['tv-1', 'tv-2'];
    const source = createSource();
    const { played, playId } = await startPlay(source);
    source.report(playId, { tvId: 'tv-1', ...FAILED });
    source.report(playId, { tvId: 'tv-2', ...PLAYING });

    expect(await played).toBe(200_000);
    expect(source.current()).toMatchObject({ playId });
  });

  it.each([
    ['song-unavailable', 'failed', [FAILED, FAILED]],
    ['sound-blocked', 'blocked the sound', [BLOCKED, BLOCKED]],
    ['sound-blocked', 'failed or blocked the sound', [BLOCKED, FAILED]],
  ])('says %s at once when all TVs %s, and silences them', async (problem, _why, reports) => {
    openTvs = ['tv-1', 'tv-2'];
    const source = createSource();
    const { played, playId } = await startPlay(source);
    reports.forEach((report, index) => source.report(playId, { tvId: openTvs[index], ...report }));

    expect(await played).toBe(problem);
    expect(sent.at(-1)).toBeNull();
  });

  it('waits for the answer of a TV that opened after the start', async () => {
    const source = createSource();
    const { played, playId } = await startPlay(source);
    openTvs = ['tv-1', 'tv-2'];
    source.report(playId, { tvId: 'tv-1', ...FAILED });
    source.report(playId, { tvId: 'tv-2', ...PLAYING });

    expect(await played).toBe(200_000);
  });

  it.each([
    ['failed', 'no TV answers', []],
    ['failed', 'one of two TVs failed and the other one is silent', [FAILED]],
    ['sound-blocked', 'one of two TVs blocked the sound and the other one is silent', [BLOCKED]],
  ])('says %s after 3 s when %s, and silences the TVs', async (problem, _why, reports) => {
    openTvs = ['tv-1', 'tv-2'];
    const source = createSource();
    const { played, playId } = await startPlay(source);
    reports.forEach((report, index) => source.report(playId, { tvId: openTvs[index], ...report }));

    await jest.advanceTimersByTimeAsync(2_999);
    expect(source.current()).not.toBeNull();
    await jest.advanceTimersByTimeAsync(1);

    expect(await played).toBe(problem);
    expect(sent.at(-1)).toBeNull();
  });

  it('waits for the new page of a TV that failed and then reloads', async () => {
    const source = createSource();
    openTvs = ['tv-1', 'tv-2'];
    const { played, playId } = await startPlay(source);
    source.report(playId, { tvId: 'tv-1', ...FAILED });
    openTvs = ['tv-2', 'tv-1-reloaded'];
    source.tvLeft();
    source.report(playId, { tvId: 'tv-1-reloaded', ...FAILED });
    source.report(playId, { tvId: 'tv-1-reloaded', ...FAILED });
    source.report(playId, { tvId: 'tv-2', ...PLAYING });

    expect(await played).toBe(200_000);
  });

  it('says song-unavailable at once when the only TV that did not answer closes', async () => {
    openTvs = ['tv-1', 'tv-2'];
    const source = createSource();
    const { played, playId } = await startPlay(source);
    source.report(playId, { tvId: 'tv-1', ...FAILED });
    openTvs = ['tv-1'];
    source.tvLeft();

    expect(await played).toBe('song-unavailable');
  });

  it('gives the only TV 3 s to come back when it reloads before its answer', async () => {
    const source = createSource();
    const { played, playId } = await startPlay(source);
    openTvs = [];
    source.tvLeft();
    await jest.advanceTimersByTimeAsync(1_000);
    openTvs = ['tv-1-reloaded'];
    source.report(playId, { tvId: 'tv-1-reloaded', ...PLAYING });

    expect(await played).toBe(200_000);
  });

  it('says failed after 3 s when the only TV closes for good before its answer', async () => {
    const source = createSource();
    const { played } = await startPlay(source);
    openTvs = [];
    source.tvLeft();
    await jest.advanceTimersByTimeAsync(3_000);

    expect(await played).toBe('failed');
  });

  it('goes on when the TV closes in the middle of the song, also when the reloaded page is blocked', async () => {
    const source = createSource();
    const playId = await playOn(source);
    openTvs = [];
    source.tvLeft();
    await jest.advanceTimersByTimeAsync(20_000);
    openTvs = ['tv-1-reloaded'];

    expect(source.report(playId, { tvId: 'tv-1-reloaded', ...BLOCKED })).toBe(true);
    await jest.advanceTimersByTimeAsync(5_000);
    expect(source.current()).toMatchObject({ playId, positionMs: 55_000 });
  });

  it('refuses the answer and the audio of a play that is over', async () => {
    const source = createSource();
    const { played, playId } = await startPlay(source);
    await jest.advanceTimersByTimeAsync(3_000);
    await played;
    const sentBefore = [...sent];

    expect(source.report(playId, { tvId: 'tv-1', ...PLAYING })).toBe(false);
    expect(source.audioPath(playId)).toBeNull();
    expect(source.current()).toBeNull();
    expect(sent).toEqual(sentBefore);
  });

  describe('a TV that opens in the middle of the song', () => {
    const positionAfter = async (ms: number, source: Source) => {
      await jest.advanceTimersByTimeAsync(ms);

      return source.current()?.positionMs;
    };

    it('gets the position of now', async () => {
      const source = createSource();
      await playOn(source);

      expect(await positionAfter(10_000, source)).toBe(40_000);
    });

    it('gets the position of the Pause, and the right one after the resume', async () => {
      const source = createSource();
      await playOn(source);
      await jest.advanceTimersByTimeAsync(5_000);
      await source.pause();

      expect(await positionAfter(60_000, source)).toBe(35_000);
      expect(source.current()?.isPaused).toBe(true);

      await source.resume(async () => 25);
      expect(await positionAfter(1_000, source)).toBe(36_000);
      expect(source.current()?.isPaused).toBe(false);
    });

    it('gets the right position after a seek, also after one in a Pause', async () => {
      const source = createSource();
      await playOn(source);
      await jest.advanceTimersByTimeAsync(5_000);
      await source.seekBy(15_000);
      expect(await positionAfter(1_000, source)).toBe(51_000);

      await source.pause();
      await source.seekBy(15_000);
      expect(await positionAfter(1_000, source)).toBe(66_000);
    });

    it('gets the position of a song that is shorter than the Song start: it played from 0', async () => {
      const source = createSource();
      await playOn(source, { result: 'playing', durationMs: 20_000 });

      expect(await positionAfter(4_000, source)).toBe(4_000);
    });

    it('hears that the song has ended', async () => {
      const source = createSource();
      await playOn(source);
      await jest.advanceTimersByTimeAsync(169_999);
      expect(source.current()?.hasEnded).toBe(false);
      await jest.advanceTimersByTimeAsync(1);

      expect(source.current()?.hasEnded).toBe(true);
    });
  });

  it('does not silence a song that is longer than the browser said (some files have no exact length)', async () => {
    const source = createSource();
    const playId = await playOn(source, {
      result: 'playing',
      durationMs: 40_000,
    });
    await jest.advanceTimersByTimeAsync(20_000);
    await source.setVolume(async () => 50);

    expect(sent.at(-1)).toMatchObject({
      playId,
      positionMs: 50_000,
      volume: 50,
    });
  });

  it('never seeks past the end of the song', async () => {
    const source = createSource();
    await playOn(source, { result: 'playing', durationMs: 40_000 });
    await source.seekBy(15_000);

    expect(source.current()?.positionMs).toBe(39_000);
  });

  it('sends the TVs each command', async () => {
    const source = createSource();
    await playOn(source);
    sent.length = 0;
    await source.pause();
    await source.resume(async () => 25);
    await source.seekBy(15_000);
    await source.setVolume(async () => 70);

    expect(sent).toMatchObject([
      { isPaused: true, volume: 25 },
      { isPaused: false, positionMs: 30_000 },
      { positionMs: 45_000 },
      { positionMs: 45_000, volume: 70 },
    ]);
  });

  it('leaves the volume as it is when getPercent throws', async () => {
    const source = createSource();
    await playOn(source);

    await expect(source.setVolume(() => Promise.reject(new Error('outdated')))).rejects.toThrow('outdated');
    expect(source.current()?.volume).toBe(25);
  });

  it('stops at once and sends silence, also when the last TV has closed', async () => {
    const source = createSource();
    const playId = await playOn(source);
    openTvs = [];
    await source.stop();

    expect(sent.at(-1)).toBeNull();
    expect(source.audioPath(playId)).toBeNull();
  });

  it('takes every command without an error when it plays nothing', async () => {
    const source = createSource();
    await source.pause();
    await source.resume(async () => 25);
    await source.seekBy(15_000);
    await source.setVolume(async () => 70);

    expect(source.current()).toBeNull();
  });
});
