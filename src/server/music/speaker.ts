import type { SongSources } from '../../shared/collections';
import type { TurnStep } from '../../shared/game';
import { createBackgroundMusic, type BackgroundPlay } from './backgroundMusic';
import { MusicError, type MusicBackend } from './musicPlayer';
import type { MusicSettingsDocument } from './musicSettings';
import type { MusicSource } from './musicSource';
import { createSourcePlayer } from './sourcePlayer';
import { createSpotifySource } from './spotifySource';

export type VolumeName = 'quietVolume' | 'revealVolume';

type CheckAllowed = () => Promise<void>;

const allow: CheckAllowed = async () => undefined;

/** Throw it in `checkAllowed` when another song or a Pause came first. */
export class SongOutdated extends Error {}

type SpeakerOptions = {
  /** Null: Spotify is no Music source, and there is no Speaker to choose. */
  music: MusicBackend | null;
  settings: MusicSettingsDocument;
  /** Plays the Song files, before Spotify. Default: none, only Spotify plays. */
  fileSource?: MusicSource;
  /** The step of the Turn, null when no game runs. */
  turnStep: () => Promise<TurnStep | null>;
  /** The Songs of the Background music. */
  backgroundSongs: () => Promise<readonly SongSources[]>;
  random: () => number;
  /** False: no new Background music song starts (no TV is open). */
  canPlayBackground: () => boolean;
};

/**
 * All music of the app. It owns the queue of the music calls, the order of the Music sources, the volume that plays now
 * and the Background music. The calls run one after another, in the order they are made, also after a call that
 * failed. Every method may throw `MusicError`, except those that say otherwise.
 */
export const createSpeaker = ({
  music,
  settings,
  fileSource,
  turnStep,
  backgroundSongs,
  random,
  canPlayBackground,
}: SpeakerOptions) => {
  const player = createSourcePlayer([
    ...(fileSource ? [fileSource] : []),
    ...(music ? [createSpotifySource({ music, settings })] : []),
  ]);
  let lastCall: Promise<unknown> = Promise.resolve();

  const enqueue = <T>(call: () => Promise<T>): Promise<T> => {
    const result = lastCall.then(call);
    lastCall = result.catch(() => undefined);

    return result;
  };

  const volumeNow = async (): Promise<VolumeName> =>
    backgroundMusic.isHeld() || (await turnStep()) === 'revealed' ? 'revealVolume' : 'quietVolume';

  const volumePercentNow = async (): Promise<number> => {
    const name = await volumeNow();

    return (await settings.get())[name];
  };

  const isGameRunning = async (): Promise<boolean> => (await turnStep()) !== null;

  const playBackgroundNow = async (sources: SongSources, isNewest: () => boolean): Promise<BackgroundPlay> => {
    if (!canPlayBackground() || backgroundMusic.isHeld() || (await isGameRunning())) {
      return 'silent';
    }

    try {
      return await player.play(sources, async () => {
        if ((await isGameRunning()) || !isNewest()) {
          throw new SongOutdated();
        }

        return { positionMs: 0, volume: await volumePercentNow() };
      });
    } catch (error) {
      if (error instanceof MusicError || error instanceof SongOutdated) {
        return 'silent';
      }

      throw error;
    }
  };

  const backgroundMusic = createBackgroundMusic({
    songs: backgroundSongs,
    play: (sources, isNewest) => enqueue(() => playBackgroundNow(sources, isNewest)),
    random,
    canPlay: canPlayBackground,
  });

  const stopBackgroundNow = async (): Promise<void> => {
    try {
      if (canPlayBackground() || (await isGameRunning())) {
        return;
      }

      backgroundMusic.stop();
      await player.pause();
    } catch (error) {
      console.error('[music-party] background music stop failed:', error instanceof Error ? error.message : error);
    }
  };

  const turnMusic = {
    /**
     * Stops the Background music, a preview and the speaker test first. Resolves to the song length in ms, or null when
     * it is unknown. `checkAllowed` runs just before the song and throws to refuse it.
     */
    play: (
      sources: SongSources,
      { positionMs, checkAllowed = allow }: { positionMs: number; checkAllowed?: CheckAllowed },
    ): Promise<number | null> =>
      player.play(sources, async () => {
        await checkAllowed();
        backgroundMusic.stop();

        return { positionMs, volume: await volumePercentNow() };
      }),
    /**
     * Sets the volume that plays now. Does nothing on a device with no volume. `checkAllowed` runs just before the change
     * and throws to refuse it.
     */
    applyVolume: async (checkAllowed: CheckAllowed = allow): Promise<void> => {
      try {
        await player.setVolume(async () => {
          await checkAllowed();

          return volumePercentNow();
        });
      } catch (error) {
        if (!(error instanceof MusicError) || error.code !== 'no-volume') {
          throw error;
        }
      }
    },
    pause: player.pause,
    /** On the Speaker that is picked now. A Speaker that did not play the song yet gets the volume that plays now. */
    resume: () => player.resume(volumePercentNow),
    /** The song goes on from where it is, on the Speaker that is picked now and at the volume that plays now. */
    moveToSpeaker: () => player.moveToSpeaker(volumePercentNow),
    seekBy: player.seekBy,
  };

  type TurnMusic = typeof turnMusic;

  return {
    /**
     * Saves the device as the Speaker and starts the Background music on it. `checkAllowed` runs inside the save and
     * throws to refuse it.
     */
    choose: async (deviceId: string, checkAllowed: CheckAllowed = allow): Promise<void> => {
      if (!music) {
        throw new MusicError('not-connected');
      }

      const device = (await music.player.devices()).find(({ id }) => id === deviceId);

      if (!device) {
        throw new MusicError('speaker-offline');
      }

      await settings.update(async (current) => {
        await checkAllowed();

        return { ...current, speaker: { id: device.id, name: device.name } };
      });
      await backgroundMusic.start();
    },
    /**
     * Saves the volume, also when it throws a `MusicError`. The song that plays changes only when this volume plays now.
     * `checkAllowed` runs inside the save and throws to refuse it.
     */
    changeVolume: async (name: VolumeName, percent: number, checkAllowed: CheckAllowed = allow): Promise<void> => {
      const { speaker } = await settings.update(async (current) => {
        await checkAllowed();

        return { ...current, [name]: percent };
      });

      await enqueue(async () => {
        if ((await volumeNow()) !== name) {
          return;
        }

        try {
          await player.setVolume(volumePercentNow);
        } catch (error) {
          if (speaker || !(error instanceof MusicError)) {
            throw error;
          }
        }
      });
    },
    /**
     * Runs the whole `call` in the queue. A `call` that waits for another method of the Speaker never ends.
     */
    playTurnMusic: <T>(call: (music: TurnMusic) => Promise<T>): Promise<T> => enqueue(() => call(turnMusic)),
    /**
     * Plays a preview or the speaker test from its start, at the Reveal volume. `checkAllowed` runs just before the
     * song and throws to refuse it. `findSources` runs in the queue, so the order of the calls stays, and it may throw too.
     * An error before the first sound leaves the Background music as it is, unless the song needed another Music source:
     * then the Background music is silent until its next song.
     */
    playOverBackground: (findSources: () => Promise<SongSources>, checkAllowed: CheckAllowed = allow): Promise<void> =>
      enqueue(() =>
        backgroundMusic.hold(async (beginHold) =>
          player.play(await findSources(), async () => {
            await checkAllowed();
            beginHold();

            return { positionMs: 0, volume: await volumePercentNow() };
          }),
        ),
      ),
    /** Pauses what plays over the Background music, then starts the Background music again. */
    returnToBackground: async (): Promise<void> => {
      await enqueue(player.pause);
      await backgroundMusic.release();
    },
    /**
     * `stop` sends no pause to the Music source. It also ends a preview and the speaker test. The song of a Turn does the
     * same when it plays; call `stop` to end them also when no Music source works. No method throws.
     */
    backgroundMusic: {
      start: backgroundMusic.start,
      startIfIdle: backgroundMusic.startIfIdle,
      stop: backgroundMusic.stop,
    },
    /** Stops the Background music and pauses its song, only while no TV is open and no game runs. Never throws. */
    stopBackgroundMusic: (): Promise<void> => enqueue(stopBackgroundNow),
  };
};

export type Speaker = ReturnType<typeof createSpeaker>;
