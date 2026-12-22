import { createBackgroundMusic, SONG_LENGTH_FALLBACK_MS, type BackgroundPlay } from './backgroundMusic';

const SONG_MS = 200_000;

describe('Background music', () => {
  let played: string[];
  let lengthMs: number | null;
  let songs: string[];
  let tvOpen: boolean;

  const backgroundMusic = () =>
    createBackgroundMusic({
      songs: async () => songs,
      play: async (spotifyId) => {
        played.push(spotifyId);

        return lengthMs;
      },
      random: () => 0.5,
      canPlay: () => tvOpen,
    });

  beforeEach(() => {
    jest.useFakeTimers();
    played = [];
    lengthMs = SONG_MS;
    songs = ['a', 'b', 'c'];
    tvOpen = true;
  });
  afterEach(() => jest.useRealTimers());

  it('plays the song that the random value chooses, and the next one when it ends', async () => {
    const music = backgroundMusic();

    await music.start();
    expect(played).toEqual(['b']);

    songs = ['d', 'e'];
    await jest.advanceTimersByTimeAsync(SONG_MS - 1);
    expect(played).toEqual(['b']);

    await jest.advanceTimersByTimeAsync(1);
    expect(played).toEqual(['b', 'e']);
  });

  it('counts a song of unknown length as the fallback length', async () => {
    lengthMs = null;
    const music = backgroundMusic();

    await music.start();
    await jest.advanceTimersByTimeAsync(SONG_LENGTH_FALLBACK_MS);

    expect(played).toEqual(['b', 'b']);
  });

  it('stays silent with no song to play', async () => {
    songs = [];

    await backgroundMusic().start();

    expect(played).toEqual([]);
  });

  it('plays no next song when the speaker played nothing', async () => {
    const music = createBackgroundMusic({
      songs: async () => songs,
      play: async (spotifyId) => {
        played.push(spotifyId);

        return 'silent';
      },
      random: () => 0,
      canPlay: () => true,
    });

    await music.start();
    await jest.advanceTimersByTimeAsync(SONG_LENGTH_FALLBACK_MS * 10);

    expect(played).toEqual(['a']);
  });

  it('a new start replaces the wait for the next song', async () => {
    const music = backgroundMusic();
    await music.start();
    await jest.advanceTimersByTimeAsync(SONG_MS / 2);

    await music.start();
    await jest.advanceTimersByTimeAsync(SONG_MS / 2);
    expect(played).toEqual(['b', 'b']);

    await jest.advanceTimersByTimeAsync(SONG_MS / 2);
    expect(played).toEqual(['b', 'b', 'b']);
  });

  it('starts no song while another song holds the speaker, and comes back when that song ends', async () => {
    const music = backgroundMusic();
    await music.start();

    await music.hold(async () => SONG_MS / 4);
    await music.start();
    await jest.advanceTimersByTimeAsync(SONG_MS / 4 - 1);
    expect(played).toEqual(['b']);

    await jest.advanceTimersByTimeAsync(1);
    expect(played).toEqual(['b', 'b']);
  });

  it('comes back at once when the hold is released', async () => {
    const music = backgroundMusic();
    await music.hold(async () => null);
    expect(music.isHeld()).toBe(true);

    await music.release();

    expect(played).toEqual(['b']);
    expect(music.isHeld()).toBe(false);
  });

  it('keeps no hold when the song that holds the speaker fails', async () => {
    const music = backgroundMusic();

    await expect(music.hold(async () => Promise.reject(new Error('speaker-offline')))).rejects.toThrow(
      'speaker-offline',
    );

    expect(music.isHeld()).toBe(false);
  });

  describe('a start when idle', () => {
    it('plays a song when nothing plays', async () => {
      await backgroundMusic().startIfIdle();

      expect(played).toEqual(['b']);
    });

    it('keeps the song that plays and its wait for the next song', async () => {
      const music = backgroundMusic();
      await music.start();
      await jest.advanceTimersByTimeAsync(SONG_MS / 2);

      await music.startIfIdle();
      expect(played).toEqual(['b']);

      await jest.advanceTimersByTimeAsync(SONG_MS / 2);
      expect(played).toEqual(['b', 'b']);
    });

    it('plays nothing while another song holds the speaker', async () => {
      const music = backgroundMusic();
      await music.hold(async () => SONG_MS);

      await music.startIfIdle();

      expect(played).toEqual([]);
    });

    it('plays nothing while another start still asks for the speaker', async () => {
      let release = (): void => undefined;
      const gate = new Promise<void>((resolve) => (release = resolve));
      const music = createBackgroundMusic({
        songs: async () => songs,
        play: async (spotifyId) => {
          await gate;
          played.push(spotifyId);

          return SONG_MS;
        },
        random: () => 0.5,
        canPlay: () => true,
      });

      const first = music.start();
      const second = music.startIfIdle();
      release();
      await Promise.all([first, second]);

      expect(played).toEqual(['b']);
    });

    it('plays again after a song that played nothing', async () => {
      let lengthOfNext: BackgroundPlay = 'silent';
      const music = createBackgroundMusic({
        songs: async () => songs,
        play: async (spotifyId) => {
          played.push(spotifyId);

          return lengthOfNext;
        },
        random: () => 0.5,
        canPlay: () => true,
      });
      await music.start();

      lengthOfNext = SONG_MS;
      await music.startIfIdle();

      expect(played).toEqual(['b', 'b']);
    });

    it('plays again after the wait for the next song ended in silence', async () => {
      const music = backgroundMusic();
      await music.start();
      songs = [];
      await jest.advanceTimersByTimeAsync(SONG_MS);

      songs = ['d', 'e'];
      await music.startIfIdle();

      expect(played).toEqual(['b', 'e']);
    });
  });

  it('ends the hold at a stop, so the next start plays at once', async () => {
    const music = backgroundMusic();
    await music.hold(async () => SONG_MS);

    music.stop();
    await music.start();

    expect([played, music.isHeld()]).toEqual([['b'], false]);
  });

  it('plays nothing after a stop', async () => {
    const music = backgroundMusic();
    await music.start();

    music.stop();
    await jest.advanceTimersByTimeAsync(SONG_MS * 2);

    expect(played).toEqual(['b']);
  });

  describe('with no TV', () => {
    it('starts no song', async () => {
      tvOpen = false;
      const music = backgroundMusic();

      await music.start();
      await music.startIfIdle();

      expect(played).toEqual([]);
    });

    it('plays no next song when the song ends, and plays again when a start comes with a TV', async () => {
      const music = backgroundMusic();
      await music.start();

      tvOpen = false;
      await jest.advanceTimersByTimeAsync(SONG_MS * 2);
      expect(played).toEqual(['b']);

      tvOpen = true;
      await music.startIfIdle();
      expect(played).toEqual(['b', 'b']);
    });

    it('plays at once when a TV opens after a hold was released with no TV', async () => {
      const music = backgroundMusic();
      await music.hold(async () => SONG_MS);

      tvOpen = false;
      await music.release();
      tvOpen = true;
      await music.startIfIdle();

      expect(played).toEqual(['b']);
    });
  });
});
