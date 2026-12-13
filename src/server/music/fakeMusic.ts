import type { SpeakerDevice } from '../../shared/music';
import { MusicError, type MusicBackend } from './musicPlayer';

/** What the fake speaker was asked to do, in order. */
export type FakeCall =
  | { action: 'play'; deviceId: string; trackUri: string; positionMs: number }
  | { action: 'setVolume'; deviceId: string; percent: number }
  | { action: 'seek'; deviceId: string; deltaMs: number }
  | { action: 'pause' | 'resume'; deviceId: string };

export type FakeMusic = MusicBackend & { calls: FakeCall[] };

/** Devices of the fake. The last three show the problem messages: asleep (listed, but a command fails), locked, no volume. */
const DEVICES: SpeakerDevice[] = [
  { id: 'sonos-salon', name: 'Sonos Salon', restricted: false, supportsVolume: true },
  { id: 'sonos-kuchnia', name: 'Sonos Kuchnia', restricted: false, supportsVolume: true },
  { id: 'sonos-lazienka', name: 'Sonos Łazienka', restricted: false, supportsVolume: true },
  { id: 'garaz-locked', name: 'Sonos Garaż', restricted: true, supportsVolume: false },
  { id: 'echo-taras', name: 'Echo Taras', restricted: false, supportsVolume: false },
];
const ASLEEP_ID = 'sonos-lazienka';
/** A fixture track (ABBA, edition aaae0004) that Spotify "cannot play": the game skips it. */
export const FAKE_UNAVAILABLE_TRACK = 'spotify:track:CCCCCCCCCCCCCCCCCCCCC1';

/**
 * A music backend that works in memory: dev without Spotify keys, e2e and unit tests.
 * The "login" is instant: the login address leads straight to the callback.
 * @returns the backend; `calls` lists what the player was asked to do.
 */
export const createFakeMusic = (): FakeMusic => {
  const calls: FakeCall[] = [];
  let connected = false;

  /** Records the command, or fails like Spotify does for a sleeping or locked device. */
  const command = async (call: FakeCall): Promise<void> => {
    if (!connected) throw new MusicError('not-connected');
    const device = DEVICES.find((d) => d.id === call.deviceId);
    if (!device || device.id === ASLEEP_ID) throw new MusicError('speaker-offline');
    if (device.restricted) throw new MusicError('speaker-restricted');
    calls.push(call);
  };

  return {
    calls,
    connected: async () => connected,
    loginUrl: (state, redirectUri) => `${redirectUri}?${new URLSearchParams({ code: 'fake-code', state })}`,
    completeLogin: async () => {
      connected = true;
    },
    player: {
      devices: async () => {
        if (!connected) throw new MusicError('not-connected');
        return DEVICES;
      },
      play: async (trackUri, deviceId, positionMs = 0) => {
        if (trackUri === FAKE_UNAVAILABLE_TRACK) throw new MusicError('track-unavailable');
        await command({ action: 'play', deviceId, trackUri, positionMs });
        return null;
      },
      setVolume: (percent, deviceId) => command({ action: 'setVolume', deviceId, percent }),
      seekBy: (deltaMs, deviceId) => command({ action: 'seek', deviceId, deltaMs }),
      pause: (deviceId) => command({ action: 'pause', deviceId }),
      resume: (deviceId) => command({ action: 'resume', deviceId }),
    },
  };
};
