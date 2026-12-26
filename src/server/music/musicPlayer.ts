import type { MusicProblem, SpeakerDevice } from '../../shared/music';

export class MusicError extends Error {
  constructor(readonly code: MusicProblem) {
    super(code);
  }
}

/** `deviceId` is null when the device has no id. */
export type Playback = { deviceId: string | null; isPlaying: boolean };

/** Every method may throw `MusicError`. */
export type MusicPlayer = {
  devices: () => Promise<SpeakerDevice[]>;
  /** Starts the song at `positionMs` (default 0). Resolves to the song length in ms, or null when the speaker does not say. */
  play: (trackUri: string, deviceId: string, positionMs?: number) => Promise<number | null>;
  setVolume: (percent: number, deviceId: string) => Promise<void>;
  pause: (deviceId: string) => Promise<void>;
  /** Jumps forward, never past the end of the song. */
  seekBy: (deltaMs: number, deviceId: string) => Promise<void>;
  resume: (deviceId: string) => Promise<void>;
  /** What the account plays now, on any device. Null when it plays nowhere. */
  playback: () => Promise<Playback | null>;
};

export type SpotifyTrack = { title: string; artist: string; year: number };

export type MusicBackend = {
  player: MusicPlayer;
  /** The login needs an address that Spotify can send the browser back to. */
  requiresPublicUrl?: boolean;
  fake?: boolean;
  connected: () => Promise<boolean>;
  loginUrl: (state: string, redirectUri: string) => string;
  completeLogin: (code: string, redirectUri: string) => Promise<void>;
  /**
   * Null when Spotify cannot play the song: drop the card. Throws `MusicError` when the request failed: 'failed' for a
   * rate limit or an outage, 'not-connected' or 'token-invalid' without a login. That says nothing about the song.
   */
  track: (spotifyId: string) => Promise<SpotifyTrack | null>;
};
