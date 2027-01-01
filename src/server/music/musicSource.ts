import type { SongSources } from '../../shared/collections';

/** `volume`: 0-100. */
export type SongStart = { positionMs: number; volume: number };

/**
 * One place a Song can play from. Every method may throw `MusicError`. After a server start a command can go to every
 * source, in order, until one throws. So a source that knows that it plays nothing must take `pause`, `resume`,
 * `moveToSpeaker`, `seekBy` and `setVolume` without an error, or the command never reaches the next source.
 */
export type MusicSource = {
  name: 'file' | 'spotify';
  has: (sources: SongSources) => boolean;
  /**
   * Resolves to the song length in ms, null when unknown. Calls `getStart` after its slow checks, just before the first
   * sound. An error before that call means that this play changed nothing. When `getStart` throws, the song must no
   * longer play: the source stays as it is and passes the error on.
   */
  play: (sources: SongSources, getStart: () => Promise<SongStart>) => Promise<number | null>;
  /** Resolves only when nothing of this source plays. */
  stop: () => Promise<void>;
  /** Pauses the song where it plays, also when another Speaker is picked now. */
  pause: () => Promise<void>;
  /** As `moveToSpeaker`, for a paused song. A song that stays on its Speaker keeps its volume. */
  resume: (getPercent: () => Promise<number>) => Promise<void>;
  /**
   * The song goes on from where it is, on the Speaker that is picked now. Calls `getPercent` (0-100) before the first
   * sound there. Does nothing when the song plays there already, or not on a Speaker.
   */
  moveToSpeaker: (getPercent: () => Promise<number>) => Promise<void>;
  /** Jumps forward, never past the end of the song. */
  seekBy: (deltaMs: number) => Promise<void>;
  /**
   * Calls `getPercent` (0-100) after its slow checks. An error of `getPercent` leaves the volume as it is. Throws
   * `no-volume` when the volume cannot change.
   */
  setVolume: (getPercent: () => Promise<number>) => Promise<void>;
};
