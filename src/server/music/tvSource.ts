import { randomUUID } from 'crypto';

import type { MusicProblem, SongFilePlay, SongFileReport, SongFileResult } from '../../shared/music';
import { MusicError } from './musicPlayer';
import type { MusicSource } from './musicSource';

const ANSWER_TIMEOUT_MS = 3_000;
/** A seek stops this long before the end, the same as on Spotify. */
const SEEK_END_MARGIN_MS = 1_000;

type TvSourceOptions = {
  /** The absolute path of a Song file, null when it is missing. */
  findFile: (file: string) => Promise<string | null>;
  /** The `tvId` of each open TV page. */
  openTvs: () => readonly string[];
  /** Runs when the open TV pages must get the new `current()`. */
  onChange: () => void;
};

type Play = {
  playId: string;
  path: string;
  /** The position at `countedFrom`. */
  positionMs: number;
  /** Null while the song does not move: before the first TV plays it, and in a Pause. */
  countedFrom: number | null;
  durationMs: number | null;
  volume: number;
  paused: boolean;
};

const positionOf = ({ positionMs, countedFrom }: Play): number =>
  Math.round(positionMs + (countedFrom === null ? 0 : performance.now() - countedFrom));

const hasEnded = (play: Play): boolean => play.durationMs !== null && positionOf(play) >= play.durationMs;

type Failures = ReadonlyMap<string, SongFileResult['result']>;

const problemOf = (failures: Failures, hasSilentTv: boolean): MusicProblem => {
  if ([...failures.values()].includes('blocked')) {
    return 'sound-blocked';
  }

  return hasSilentTv || !failures.size ? 'failed' : 'song-unavailable';
};

/**
 * Plays a Song file on every open TV page. A song counts as played when one page says so; a page has 3 s to answer. After
 * that the song goes on also when every page closes or blocks the sound, so a reloaded page can join it. A stop is done
 * when the silence is sent: a TV page that lost its stream cannot answer.
 */
export const createTvSource = ({ findFile, openTvs, onChange }: TvSourceOptions) => {
  let playing: Play | null = null;
  let question: { answer: (report: SongFileReport) => void; tvLeft: () => void } | undefined;

  const change = (next: Play | null): void => {
    playing = next;
    onChange();
  };

  const firstSound = (): Promise<number | null> => {
    const failures = new Map<string, SongFileResult['result']>();
    const hasSilentTv = (): boolean => openTvs().some((tvId) => !failures.has(tvId));

    return new Promise<number | null>((resolve, reject) => {
      const fail = (): void => reject(new MusicError(problemOf(failures, hasSilentTv())));
      const timeout = setTimeout(fail, ANSWER_TIMEOUT_MS).unref();

      const failWhenAllFailed = (): void => {
        if (openTvs().length && !hasSilentTv()) {
          clearTimeout(timeout);
          fail();
        }
      };

      question = {
        answer: (report) => {
          if (report.result === 'playing') {
            clearTimeout(timeout);

            return resolve(report.durationMs);
          }

          failures.set(report.tvId, report.result);
          failWhenAllFailed();
        },
        tvLeft: failWhenAllFailed,
      };
    }).finally(() => (question = undefined));
  };

  const source: MusicSource = {
    name: 'file',
    has: ({ file }) => file !== undefined,
    play: async ({ file }, getStart) => {
      if (!openTvs().length) {
        throw new MusicError('no-screen');
      }

      const path = file === undefined ? null : await findFile(file);

      if (path === null) {
        throw new MusicError('song-unavailable');
      }

      const { positionMs, volume } = await getStart();
      const play: Play = {
        playId: randomUUID(),
        path,
        positionMs,
        countedFrom: null,
        durationMs: null,
        volume,
        paused: false,
      };
      change(play);

      try {
        const durationMs = await firstSound();
        const isTooShort = durationMs !== null && durationMs <= positionMs;
        playing = { ...play, durationMs, positionMs: isTooShort ? 0 : positionMs, countedFrom: performance.now() };

        return durationMs;
      } catch (error) {
        change(null);

        throw error;
      }
    },
    stop: async () => change(null),
    pause: async () => {
      if (playing) {
        change({ ...playing, positionMs: positionOf(playing), countedFrom: null, paused: true });
      }
    },
    resume: async () => {
      if (playing) {
        change({ ...playing, positionMs: positionOf(playing), countedFrom: performance.now(), paused: false });
      }
    },
    seekBy: async (deltaMs) => {
      if (!playing) {
        return;
      }

      const now = positionOf(playing);
      const latest = playing.durationMs === null ? Infinity : playing.durationMs - SEEK_END_MARGIN_MS;
      change({
        ...playing,
        positionMs: Math.max(now, Math.min(now + deltaMs, latest)),
        countedFrom: playing.paused ? null : performance.now(),
      });
    },
    setVolume: async (getPercent) => {
      if (!playing) {
        return;
      }

      const volume = await getPercent();
      change({ ...playing, volume });
    },
  };

  return {
    ...source,
    /** What the TV pages must play now. Null means silence. */
    current: (): SongFilePlay | null => {
      if (!playing) {
        return null;
      }

      const { playId, volume, paused } = playing;

      return { playId, positionMs: positionOf(playing), volume, paused, hasEnded: hasEnded(playing) };
    },
    /** Takes the answer of a TV page. False when this play is over: the page must be silent. */
    report: (playId: string, report: SongFileReport): boolean => {
      if (playing?.playId !== playId) {
        return false;
      }

      question?.answer(report);

      return true;
    },
    /** Call it after a TV page closed: the app no longer waits for its answer. */
    tvLeft: (): void => question?.tvLeft(),
    /** The absolute path of the Song file that plays now, null for any other `playId`. */
    audioPath: (playId: string): string | null => (playing?.playId === playId ? playing.path : null),
  };
};

export type TvSource = ReturnType<typeof createTvSource>;
