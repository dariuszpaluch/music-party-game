/** A song whose length the speaker does not say counts as this long (ms). */
export const SONG_LENGTH_FALLBACK_MS = 180_000;

/** The song length in ms, null when the speaker does not say it, `silent` when nothing plays. */
export type BackgroundPlay = number | null | 'silent';

type BackgroundMusicOptions<Song> = {
  /** The Songs that may play. */
  songs: () => Promise<readonly Song[]>;
  /** `isNewest` is false when a newer start came: then this song must not play. */
  play: (song: Song, isNewest: () => boolean) => Promise<BackgroundPlay>;
  random: () => number;
  /** False: no new song starts (no TV is open). */
  canPlay: () => boolean;
};

/**
 * The Background music: a random song, and the next one when it ends. `hold` lets another song (a preview, the speaker
 * test) play until it ends or until `release`. A failure of its own random song is logged, never thrown.
 */
export const createBackgroundMusic = <Song>({ songs, play, random, canPlay }: BackgroundMusicOptions<Song>) => {
  let nextSong: ReturnType<typeof setTimeout> | undefined;
  let isHeld = false;
  let runningStarts = 0;
  let newestStart = 0;

  const cancelNextSong = (): void => {
    clearTimeout(nextSong);
    nextSong = undefined;
  };

  const after = (lengthMs: number | null, then: () => Promise<void>): void => {
    cancelNextSong();
    nextSong = setTimeout(() => {
      nextSong = undefined;
      void then();
    }, lengthMs ?? SONG_LENGTH_FALLBACK_MS);
    nextSong.unref();
  };

  const playRandomSong = async (): Promise<void> => {
    if (isHeld) {
      return;
    }

    cancelNextSong();

    if (!canPlay()) {
      return;
    }

    runningStarts++;
    const thisStart = ++newestStart;

    try {
      const playable = await songs();
      const song = playable[Math.floor(random() * playable.length)];

      if (song === undefined) {
        return;
      }

      const lengthMs = await play(song, () => thisStart === newestStart);

      if (lengthMs !== 'silent') {
        after(lengthMs, start);
      }
    } finally {
      runningStarts--;
    }
  };

  const start = (): Promise<void> =>
    playRandomSong().catch((error: unknown) =>
      console.error('[music-party] background music failed:', error instanceof Error ? error.message : error),
    );

  const release = (): Promise<void> => {
    isHeld = false;

    return start();
  };

  const isIdle = (): boolean => !isHeld && nextSong === undefined && runningStarts === 0;

  return {
    start,
    /** Starts only when no song of its own or of a hold plays or waits, and no other start still runs. */
    startIfIdle: (): Promise<void> => (isIdle() ? start() : Promise.resolve()),
    release,
    /**
     * The hold begins when `playOther` calls `beginHold`, at the latest when its song plays. Throws what `playOther`
     * throws. After an error before `beginHold` everything stays as it was, after a later one nothing is held.
     */
    hold: async (playOther: (beginHold: () => void) => Promise<number | null>): Promise<void> => {
      let hasBegun = false;

      const beginHold = (): void => {
        hasBegun = true;
        cancelNextSong();
        isHeld = true;
      };

      try {
        const lengthMs = await playOther(beginHold);
        beginHold();
        after(lengthMs, release);
      } catch (error) {
        if (hasBegun) {
          isHeld = false;
        }

        throw error;
      }
    },
    isHeld: () => isHeld,
    /** Ends the hold too: the next start plays at once. */
    stop: (): void => {
      cancelNextSong();
      isHeld = false;
    },
  };
};

export type BackgroundMusic = ReturnType<typeof createBackgroundMusic>;
