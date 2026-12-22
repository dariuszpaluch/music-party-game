import type { SpeakerDevice } from '../../shared/music';
import type { BackgroundMusic } from './backgroundMusic';
import { MusicError, type MusicBackend } from './musicPlayer';
import type { MusicSettingsDocument } from './musicSettings';

type SpeakerOptions = { music: MusicBackend; settings: MusicSettingsDocument };

/**
 * The Speaker that the host chose. It owns the one queue of the speaker calls: they run one after another, in the
 * order they are made, also after a call that failed. Every method may throw `MusicError`.
 */
export const createSpeaker = ({ music, settings }: SpeakerOptions) => {
  let lastCall: Promise<unknown> = Promise.resolve();

  const enqueue = <T>(call: () => Promise<T>): Promise<T> => {
    const result = lastCall.then(call);
    lastCall = result.catch(() => undefined);

    return result;
  };

  const device = async (): Promise<SpeakerDevice> => {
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

  return {
    /** Runs `call` after the calls before it. A `call` that waits for another `enqueue` never ends. */
    enqueue,
    /** The chosen device, ready to play. Does not wait in the queue. */
    device,
    /**
     * Plays the song from its start, at the Reveal volume when the device has a volume. `hold` starts only when the
     * song can play now, so a device problem leaves the Background music as it is.
     */
    playAtRevealVolume: (trackUri: string, hold: BackgroundMusic['hold']): Promise<void> =>
      enqueue(async () => {
        const { id, supportsVolume } = await device();

        await hold(async () => {
          if (supportsVolume) {
            await music.player.setVolume((await settings.get()).revealVolume, id);
          }

          return music.player.play(trackUri, id);
        });
      }),
    pause: (): Promise<void> => enqueue(async () => music.player.pause((await device()).id)),
  };
};

export type Speaker = ReturnType<typeof createSpeaker>;
