import type { SpeakerDevice } from '../../shared/music';
import { MusicError, type MusicBackend } from './musicPlayer';
import type { MusicSettingsDocument } from './musicSettings';
import type { MusicSource } from './musicSource';

type SpotifySourceOptions = {
  music: Pick<MusicBackend, 'connected' | 'player'>;
  settings: Pick<MusicSettingsDocument, 'get'>;
};

/** Spotify plays on the Speaker that the host chose. */
export const createSpotifySource = ({ music, settings }: SpotifySourceOptions): MusicSource => {
  let startedOnId: string | undefined;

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

  const mayPlayOn = async (deviceId: string): Promise<boolean> => {
    const playback = await music.player.playback();

    return !!playback?.isPlaying && (playback.deviceId === null || playback.deviceId === deviceId);
  };

  return {
    name: 'spotify',
    has: ({ spotifyId }) => spotifyId !== undefined,
    play: async ({ spotifyId }, getStart) => {
      if (spotifyId === undefined) {
        throw new MusicError('song-unavailable');
      }

      const device = await findDevice();
      const { positionMs, volume } = await getStart();

      if (device.supportsVolume) {
        await music.player.setVolume(volume, device.id);
      }

      startedOnId = device.id;

      return music.player.play(`spotify:track:${spotifyId}`, device.id, positionMs);
    },
    stop: async () => {
      const deviceId = startedOnId ?? (await settings.get()).speaker?.id;

      if (deviceId === undefined) {
        return;
      }

      try {
        await music.player.pause(deviceId);
      } catch (error) {
        if (await mayPlayOn(deviceId)) {
          throw error;
        }
      }
    },
    pause: async () => music.player.pause((await findDevice()).id),
    resume: async () => music.player.resume((await findDevice()).id),
    seekBy: async (deltaMs) => music.player.seekBy(deltaMs, (await findDevice()).id),
    setVolume: async (getPercent) => {
      const device = await findDevice();
      const percent = await getPercent();

      if (!device.supportsVolume) {
        throw new MusicError('no-volume');
      }

      await music.player.setVolume(percent, device.id);
    },
  };
};
