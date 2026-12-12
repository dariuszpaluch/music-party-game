// Speaker and Spotify types that both the server and the host screen read. Phones never get any of this.

/** Why a speaker action failed. The host screen shows the text of the code. `track-unavailable`: Spotify cannot play that track. */
export const MUSIC_PROBLEMS = [
  'not-connected',
  'token-invalid',
  'speaker-offline',
  'speaker-restricted',
  'premium-required',
  'no-volume',
  'no-speaker',
  'rate-limited',
  'track-unavailable',
  'failed',
] as const;
export type MusicProblem = (typeof MUSIC_PROBLEMS)[number];

/** A Spotify Connect device. `restricted`: Spotify refuses Web API commands for it. */
export type SpeakerDevice = { id: string; name: string; restricted: boolean; supportsVolume: boolean };

/** The speaker the host picked. */
export type SpeakerChoice = { id: string; name: string };

/** Answer of `GET /api/host/music`: everything the settings panel shows. `problem` is why the devices are missing. */
export type MusicStatus = {
  connected: boolean;
  /** The dev speaker without Spotify keys (`pnpm dev`): the host screen says "Spotify (fake)". */
  fake?: boolean;
  speaker: SpeakerChoice | null;
  /** The most the speaker plays: the reveal. */
  volume: number;
  /** What the speaker plays while the players guess, so people can talk. */
  guessVolume: number;
  devices: SpeakerDevice[];
  problem: MusicProblem | null;
};

export const VOLUME_DEFAULT = 50;
/** Half of the default volume: the guess volume before it was its own setting. */
export const GUESS_VOLUME_DEFAULT = 25;
export const VOLUME_MAX = 100;
/** How far "+15 s" jumps the song, in ms. */
export const SEEK_STEP_MS = 15_000;

/** `/admin?spotify=<reason>`: why a Spotify login did not finish. The settings panel shows it once. */
export const LOGIN_PARAM = 'spotify';
export const LOGIN_PROBLEMS = ['failed', 'no-public-url'] as const;
export type LoginProblem = (typeof LOGIN_PROBLEMS)[number];
