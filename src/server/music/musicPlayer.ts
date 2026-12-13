import type { MusicProblem, SpeakerDevice } from '../../shared/music';

/** A speaker action failed for a reason the host can fix. The host screen shows the text of `code`. */
export class MusicError extends Error {
  /** @param code - Why it failed. */
  constructor(readonly code: MusicProblem) {
    super(code);
  }
}

/** The speaker: lists Spotify Connect devices and plays on one of them. Every method may throw `MusicError`. */
export type MusicPlayer = {
  devices: () => Promise<SpeakerDevice[]>;
  /**
   * Starts the track at `positionMs` (default 0). Resolves to the track length in ms, or null when the speaker does
   * not say.
   */
  play: (trackUri: string, deviceId: string, positionMs?: number) => Promise<number | null>;
  setVolume: (percent: number, deviceId: string) => Promise<void>;
  pause: (deviceId: string) => Promise<void>;
  /** Jumps forward in the playing track (the end of the track at most). */
  seekBy: (deltaMs: number, deviceId: string) => Promise<void>;
  /** Continues the paused track. */
  resume: (deviceId: string) => Promise<void>;
};

/** The player plus the Spotify login. The real one talks to Spotify; the fake one answers from memory. */
export type MusicBackend = {
  player: MusicPlayer;
  /** The real login needs an address Spotify can send the browser back to; the host link must not guess it. */
  requiresPublicUrl?: boolean;
  /** The dev fake used because the app has no Spotify keys: the host screen says so. */
  fake?: boolean;
  connected: () => Promise<boolean>;
  /** Where the host's browser goes to log in. */
  loginUrl: (state: string, redirectUri: string) => string;
  /** Finishes the login with the code Spotify sent back. */
  completeLogin: (code: string, redirectUri: string) => Promise<void>;
};
