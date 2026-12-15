import type { MusicProblem, SpeakerDevice } from '../../shared/music';

export class MusicError extends Error {
  constructor(readonly code: MusicProblem) {
    super(code);
  }
}

/** Every method may throw `MusicError`. */
export type MusicPlayer = {
  devices: () => Promise<SpeakerDevice[]>;
  /** Starts the track at `positionMs` (default 0). Resolves to the track length in ms, or null when the speaker does not say. */
  play: (trackUri: string, deviceId: string, positionMs?: number) => Promise<number | null>;
  setVolume: (percent: number, deviceId: string) => Promise<void>;
  pause: (deviceId: string) => Promise<void>;
  /** Jumps forward, never past the end of the track. */
  seekBy: (deltaMs: number, deviceId: string) => Promise<void>;
  resume: (deviceId: string) => Promise<void>;
};

export type MusicBackend = {
  player: MusicPlayer;
  /** The real login needs an address Spotify can send the browser back to; the host link must not guess it. */
  requiresPublicUrl?: boolean;
  /** The dev fake used because the app has no Spotify keys: the host screen says so. */
  fake?: boolean;
  connected: () => Promise<boolean>;
  loginUrl: (state: string, redirectUri: string) => string;
  completeLogin: (code: string, redirectUri: string) => Promise<void>;
};
