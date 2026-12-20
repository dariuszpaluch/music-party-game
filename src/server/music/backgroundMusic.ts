/** A song whose length the speaker does not say counts as this long (ms). */
export const SONG_LENGTH_FALLBACK_MS = 180_000;

/** The song length in ms, null when the speaker does not say it, `silent` when nothing plays. */
export type BackgroundPlay = number | null | 'silent';

type BackgroundMusicOptions = {
  /** The Spotify ids that may play. */
  songs: () => Promise<readonly string[]>;
  play: (spotifyId: string) => Promise<BackgroundPlay>;
  random: () => number;
};

/**
 * The Background music: a random song, and the next one when it ends. `hold` lets another song (a preview, the speaker
 * test) play until it ends or until `release`. A failure of the songs or of the speaker is logged, never thrown.
 */
export const createBackgroundMusic = ({ songs, play, random }: BackgroundMusicOptions) => {
  let nextSong: ReturnType<typeof setTimeout> | undefined;
  let isHeld = false;

  const after = (lengthMs: number | null, then: () => Promise<void>): void => {
    clearTimeout(nextSong);
    nextSong = setTimeout(() => void then(), lengthMs ?? SONG_LENGTH_FALLBACK_MS);
    nextSong.unref();
  };

  const playRandomSong = async (): Promise<void> => {
    if (isHeld) {
      return;
    }

    clearTimeout(nextSong);

    const spotifyIds = await songs();
    const spotifyId = spotifyIds[Math.floor(random() * spotifyIds.length)];

    if (spotifyId === undefined) {
      return;
    }

    const lengthMs = await play(spotifyId);

    if (lengthMs !== 'silent') {
      after(lengthMs, start);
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

  return {
    start,
    release,
    /** Throws what `playOther` throws, and then holds nothing. */
    hold: async (playOther: () => Promise<number | null>): Promise<void> => {
      clearTimeout(nextSong);
      isHeld = true;

      try {
        after(await playOther(), release);
      } catch (error) {
        isHeld = false;

        throw error;
      }
    },
    isHeld: () => isHeld,
    stop: () => clearTimeout(nextSong),
  };
};

export type BackgroundMusic = ReturnType<typeof createBackgroundMusic>;
