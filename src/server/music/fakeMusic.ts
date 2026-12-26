import type { SpeakerDevice } from '../../shared/music';
import { MusicError, type MusicBackend, type SpotifyTrack } from './musicPlayer';

export type FakeCall =
  | { action: 'play'; deviceId: string; trackUri: string; positionMs: number }
  | { action: 'setVolume'; deviceId: string; percent: number }
  | { action: 'seek'; deviceId: string; deltaMs: number }
  | { action: 'pause' | 'resume'; deviceId: string };

export type FakeMusic = MusicBackend & {
  calls: FakeCall[];
  /** Spotify is not connected again, as after a restart of the server. */
  loseLogin: () => void;
};

const DEVICES: SpeakerDevice[] = [
  { id: 'sonos-salon', name: 'Sonos Salon', restricted: false, supportsVolume: true },
  { id: 'sonos-kuchnia', name: 'Sonos Kuchnia', restricted: false, supportsVolume: true },
  { id: 'sonos-lazienka', name: 'Sonos Łazienka', restricted: false, supportsVolume: true },
  { id: 'garaz-locked', name: 'Sonos Garaż', restricted: true, supportsVolume: false },
  { id: 'echo-taras', name: 'Echo Taras', restricted: false, supportsVolume: false },
];
const ASLEEP_ID = 'sonos-lazienka';
export const FAKE_UNAVAILABLE_TRACK = 'spotify:track:CCCCCCCCCCCCCCCCCCCCC1';

const FAKE_YEAR_FROM = 1960;
const FAKE_YEARS = 60;

/** The same id gives the same data. */
export const fakeTrack = (spotifyId: string): SpotifyTrack => ({
  title: `Piosenka ${spotifyId.slice(-4)}`,
  artist: 'Zespół Testowy',
  year: FAKE_YEAR_FROM + ([...spotifyId].reduce((sum, char) => sum + char.charCodeAt(0), 0) % FAKE_YEARS),
});

/** `trackGate`: every card data request waits for it. The login address leads straight to the callback. */
export const createFakeMusic = ({ trackGate }: { trackGate?: () => Promise<void> } = {}): FakeMusic => {
  const calls: FakeCall[] = [];
  let connected = false;

  const command = async (call: FakeCall): Promise<void> => {
    if (!connected) {
      throw new MusicError('not-connected');
    }

    const device = DEVICES.find((d) => d.id === call.deviceId);

    if (!device || device.id === ASLEEP_ID) {
      throw new MusicError('speaker-offline');
    }

    if (device.restricted) {
      throw new MusicError('speaker-restricted');
    }

    calls.push(call);
  };

  return {
    calls,
    loseLogin: () => {
      connected = false;
    },
    connected: async () => connected,
    loginUrl: (state, redirectUri) => `${redirectUri}?${new URLSearchParams({ code: 'fake-code', state })}`,
    completeLogin: async () => {
      connected = true;
    },
    track: async (spotifyId) => {
      await trackGate?.();

      return `spotify:track:${spotifyId}` === FAKE_UNAVAILABLE_TRACK ? null : fakeTrack(spotifyId);
    },
    player: {
      devices: async () => {
        if (!connected) {
          throw new MusicError('not-connected');
        }

        return DEVICES;
      },
      play: async (trackUri, deviceId, positionMs = 0) => {
        if (trackUri === FAKE_UNAVAILABLE_TRACK) {
          throw new MusicError('song-unavailable');
        }

        await command({ action: 'play', deviceId, trackUri, positionMs });

        return null;
      },
      setVolume: (percent, deviceId) => command({ action: 'setVolume', deviceId, percent }),
      seekBy: (deltaMs, deviceId) => command({ action: 'seek', deviceId, deltaMs }),
      pause: (deviceId) => command({ action: 'pause', deviceId }),
      resume: (deviceId) => command({ action: 'resume', deviceId }),
      playback: async () => {
        const last = calls.filter(({ action }) => ['play', 'pause', 'resume'].includes(action)).at(-1);

        return last ? { deviceId: last.deviceId, isPlaying: last.action !== 'pause' } : null;
      },
    },
  };
};
