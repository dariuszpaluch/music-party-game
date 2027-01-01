/**
 * `song-unavailable`: no Music source can play that song. `sound-blocked`: the browser of the TV refuses to play sound.
 * `no-screen`: no TV is open to play a Song file. `source-not-stopped`: the last Music source may still play, so the next
 * one stays silent.
 */
export const MUSIC_PROBLEMS = [
  'not-connected',
  'token-invalid',
  'speaker-offline',
  'speaker-restricted',
  'premium-required',
  'no-volume',
  'no-speaker',
  'rate-limited',
  'song-unavailable',
  'sound-blocked',
  'no-screen',
  'source-not-stopped',
  'failed',
] as const;
export type MusicProblem = (typeof MUSIC_PROBLEMS)[number];

/** Only a new Spotify login solves the problem: a retry cannot help. */
export const isLoginLost = (problem: MusicProblem): boolean =>
  problem === 'not-connected' || problem === 'token-invalid';

/** `restricted`: Spotify refuses Web API commands for the device. */
export type SpeakerDevice = { id: string; name: string; restricted: boolean; supportsVolume: boolean };

export type SpeakerChoice = { id: string; name: string };

/** `problem` is why the devices are missing. Null also when the server has no Spotify keys: then `connected` is false. */
export type MusicStatus = {
  connected: boolean;
  /** A Song of the picked Collections has a Song file, so it can play on the TV without a Speaker. */
  canPlaySongFiles: boolean;
  /** As in `CollectionPickStatus`. */
  isSpotifyNeeded: boolean;
  /** The dev speaker without Spotify keys (`pnpm dev`). */
  fake?: boolean;
  speaker: SpeakerChoice | null;
  /** The most the speaker plays. */
  revealVolume: number;
  /** The volume before the reveal, low so people can talk. */
  quietVolume: number;
  devices: SpeakerDevice[];
  problem: MusicProblem | null;
};

export const REVEAL_VOLUME_DEFAULT = 50;
export const QUIET_VOLUME_DEFAULT = 25;
export const VOLUME_MAX = 100;
export const SEEK_STEP_MS = 15_000;

/** Query parameter of `/admin?spotify=<reason>`: why a Spotify login did not finish. */
export const LOGIN_PARAM = 'spotify';
export const LOGIN_PROBLEMS = ['failed', 'no-public-url', 'no-keys'] as const;
export type LoginProblem = (typeof LOGIN_PROBLEMS)[number];

/** The event of the TV stream that carries a `SongFileEvent`: `null` for silence. */
export const SONG_FILE_EVENT = 'song-file';

export type SongFilePlay = {
  /** Random, new for each play. It also is the address of the audio. */
  playId: string;
  /** Where the song is at the moment of sending. */
  positionMs: number;
  /** 0-100. */
  volume: number;
  isPaused: boolean;
  /**
   * The song is over by the length that a TV page gave. That length can be too short, so a page that
   * plays the song goes on, and any other page stays silent.
   */
  hasEnded: boolean;
};

/** Names one open stream of a TV page. A reload gives a new one. */
type TvStream = { tvId: string };

/** The data of a `SONG_FILE_EVENT`. */
export type SongFileEvent = (SongFilePlay & TvStream) | null;

/**
 * What one TV page says about a `SongFilePlay`. `durationMs` is null when the browser does not know the length.
 * `blocked`: the browser refuses to play sound before a click on the page.
 */
export type SongFileResult = { result: 'playing'; durationMs: number | null } | { result: 'blocked' | 'failed' };

/** `tvId` comes from the last `SongFileEvent` of the page. */
export type SongFileReport = SongFileResult & TvStream;
