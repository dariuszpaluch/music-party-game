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
  const mayPlayOn = new Set<string>();
  let songDeviceId: string | undefined;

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

  const isStillPlaying = async (): Promise<boolean> => {
    const playback = await music.player.playback();

    return !!playback?.isPlaying && (playback.deviceId === null || mayPlayOn.has(playback.deviceId));
  };

  const resumeOn = async ({ id, supportsVolume }: SpeakerDevice, getPercent: () => Promise<number>): Promise<void> => {
    if (id !== songDeviceId && supportsVolume) {
      await music.player.setVolume(await getPercent(), id);
    }

    mayPlayOn.add(id);
    await music.player.resume(id);
    songDeviceId = id;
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

      mayPlayOn.add(device.id);
      const durationMs = await music.player.play(`spotify:track:${spotifyId}`, device.id, positionMs);
      songDeviceId = device.id;

      return durationMs;
    },
    stop: async () => {
      const { speaker } = await settings.get();

      if (!mayPlayOn.size && speaker) {
        mayPlayOn.add(speaker.id);
      }

      let refusal: unknown;

      for (const deviceId of mayPlayOn) {
        try {
          await music.player.pause(deviceId);
          mayPlayOn.delete(deviceId);
        } catch (error) {
          refusal = error;
        }
      }

      if (mayPlayOn.size && (await isStillPlaying())) {
        throw refusal;
      }

      mayPlayOn.clear();
    },
    pause: async () => music.player.pause(songDeviceId ?? (await findDevice()).id),
    resume: async (getPercent) => resumeOn(await findDevice(), getPercent),
    moveToSpeaker: async (getPercent) => {
      const device = await findDevice();

      if (device.id !== songDeviceId) {
        await resumeOn(device, getPercent);
      }
    },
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
