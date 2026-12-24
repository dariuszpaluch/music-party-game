import type { TurnStep } from '../../shared/game';
import type { SpeakerDevice } from '../../shared/music';
import { createBackgroundMusic, type BackgroundPlay } from './backgroundMusic';
import { MusicError, type MusicBackend } from './musicPlayer';
import type { MusicSettingsDocument } from './musicSettings';

export type VolumeName = 'quietVolume' | 'revealVolume';

type SpeakerOptions = {
  music: MusicBackend;
  settings: MusicSettingsDocument;
  /** The step of the Turn, null when no game runs. */
  turnStep: () => Promise<TurnStep | null>;
  /** The Spotify ids of the Background music. */
  backgroundSongs: () => Promise<readonly string[]>;
  random: () => number;
  /** False: no new Background music song starts (no TV is open). */
  canPlayBackground: () => boolean;
};

/**
 * The Speaker that the host chose. It owns the queue of the speaker calls, the choice of the device, the volume that
 * plays now and the Background music. The calls run one after another, in the order they are made, also after a call
 * that failed. Every method may throw `MusicError`, except those that say otherwise.
 */
export const createSpeaker = ({
  music,
  settings,
  turnStep,
  backgroundSongs,
  random,
  canPlayBackground,
}: SpeakerOptions) => {
  let lastCall: Promise<unknown> = Promise.resolve();

  const enqueue = <T>(call: () => Promise<T>): Promise<T> => {
    const result = lastCall.then(call);
    lastCall = result.catch(() => undefined);

    return result;
  };

  const findDevice = async (): Promise<SpeakerDevice> => {
    if (!(await music.connected())) {
      throw new MusicError('not-connected');
    }

    const { speaker } = await settings.get();

    if (!speaker) {
      throw new MusicError('no-speaker');
    }

    const chosen = (await music.player.devices()).find(({ id }) => id === speaker.id);

    if (!chosen) {
      throw new MusicError('speaker-offline');
    }

    if (chosen.restricted) {
      throw new MusicError('speaker-restricted');
    }

    return chosen;
  };

  const volumeNow = async (): Promise<VolumeName> =>
    backgroundMusic.isHeld() || (await turnStep()) === 'revealed' ? 'revealVolume' : 'quietVolume';

  const applyVolume = async ({ id, supportsVolume }: SpeakerDevice): Promise<void> => {
    if (supportsVolume) {
      const name = await volumeNow();
      await music.player.setVolume((await settings.get())[name], id);
    }
  };

  const playOn = async (device: SpeakerDevice, trackUri: string, positionMs?: number): Promise<number | null> => {
    await applyVolume(device);

    return music.player.play(trackUri, device.id, positionMs);
  };

  const isGameRunning = async (): Promise<boolean> => (await turnStep()) !== null;

  const playBackgroundNow = async (spotifyId: string, isNewest: () => boolean): Promise<BackgroundPlay> => {
    if (!canPlayBackground() || backgroundMusic.isHeld() || (await isGameRunning())) {
      return 'silent';
    }

    try {
      const device = await findDevice();

      if ((await isGameRunning()) || !isNewest()) {
        return 'silent';
      }

      return await playOn(device, `spotify:track:${spotifyId}`);
    } catch (error) {
      if (error instanceof MusicError) {
        return 'silent';
      }

      throw error;
    }
  };

  const backgroundMusic = createBackgroundMusic({
    songs: backgroundSongs,
    play: (spotifyId, isNewest) => enqueue(() => playBackgroundNow(spotifyId, isNewest)),
    random,
    canPlay: canPlayBackground,
  });

  const stopBackgroundNow = async (): Promise<void> => {
    try {
      if (canPlayBackground() || (await isGameRunning())) {
        return;
      }

      backgroundMusic.stop();
      await music.player.pause((await findDevice()).id);
    } catch (error) {
      console.error('[music-party] background music stop failed:', error instanceof Error ? error.message : error);
    }
  };

  const findTurnDevice = async () => {
    const device = await findDevice();

    return {
      /**
       * Stops the Background music, a preview and the speaker test first. Resolves to the song length in ms, or null
       * when the speaker does not say.
       */
      play: (trackUri: string, positionMs: number): Promise<number | null> => {
        backgroundMusic.stop();

        return playOn(device, trackUri, positionMs);
      },
      /** Sets the volume that plays now. Does nothing on a device with no volume. */
      applyVolume: () => applyVolume(device),
      pause: () => music.player.pause(device.id),
      resume: () => music.player.resume(device.id),
      seekBy: (deltaMs: number) => music.player.seekBy(deltaMs, device.id),
    };
  };

  type TurnDevice = Awaited<ReturnType<typeof findTurnDevice>>;

  return {
    /** Saves the device as the Speaker and starts the Background music on it. */
    choose: async (deviceId: string): Promise<void> => {
      const device = (await music.player.devices()).find(({ id }) => id === deviceId);

      if (!device) {
        throw new MusicError('speaker-offline');
      }

      await settings.update((current) => ({ ...current, speaker: { id: device.id, name: device.name } }));
      await backgroundMusic.start();
    },
    /** Saves the volume, also when it throws. The speaker changes only when this volume plays now. */
    changeVolume: async (name: VolumeName, percent: number): Promise<void> => {
      const { speaker } = await settings.update((current) => ({ ...current, [name]: percent }));

      if (!speaker) {
        return;
      }

      await enqueue(async () => {
        if ((await volumeNow()) !== name) {
          return;
        }

        const device = await findDevice();

        if (!device.supportsVolume) {
          throw new MusicError('no-volume');
        }

        await applyVolume(device);
      });
    },
    /**
     * Runs the whole `call` in the queue. `findTurnDevice` gives the chosen device, ready to play. A `call` that waits
     * for another method of the Speaker never ends.
     */
    playTurnMusic: <T>(call: (findDevice: () => Promise<TurnDevice>) => Promise<T>): Promise<T> =>
      enqueue(() => call(findTurnDevice)),
    /**
     * Plays a preview or the speaker test from its start, at the Reveal volume. `checkAllowed` runs just before the
     * song and throws to refuse it. A refusal or a device problem leaves the Background music as it is.
     */
    playOverBackground: (trackUri: string, checkAllowed = async (): Promise<void> => undefined): Promise<void> =>
      enqueue(async () => {
        const device = await findDevice();
        await checkAllowed();
        await backgroundMusic.hold(() => playOn(device, trackUri));
      }),
    /** Pauses what plays over the Background music, then starts the Background music again. */
    returnToBackground: async (): Promise<void> => {
      await enqueue(async () => music.player.pause((await findDevice()).id));
      await backgroundMusic.release();
    },
    /**
     * `stop` sends no pause to the speaker. It also ends a preview and the speaker test. The song of a Turn does the
     * same when it plays; call `stop` to end them also when the speaker is offline. No method throws.
     */
    backgroundMusic: {
      start: backgroundMusic.start,
      startIfIdle: backgroundMusic.startIfIdle,
      stop: backgroundMusic.stop,
    },
    /** Stops the Background music and pauses the speaker, only while no TV is open and no game runs. Never throws. */
    stopBackgroundMusic: (): Promise<void> => enqueue(stopBackgroundNow),
  };
};

export type Speaker = ReturnType<typeof createSpeaker>;
