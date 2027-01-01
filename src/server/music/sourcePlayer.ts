import { MusicError } from './musicPlayer';
import type { MusicSource } from './musicSource';

const STOP_TRIES = 2;

export type SourcePlayer = Omit<MusicSource, 'name' | 'has' | 'stop'>;

const reasonOf = (error: unknown): string => {
  if (error instanceof MusicError) {
    return error.code;
  }

  return error instanceof Error ? error.name : 'unknown';
};

const isAboutTheSong = (error: unknown): boolean => error instanceof MusicError && error.code === 'song-unavailable';

const stopFully = async (source: MusicSource): Promise<void> => {
  for (let attempt = 1; attempt <= STOP_TRIES; attempt += 1) {
    try {
      await source.stop();

      return;
    } catch (error) {
      console.warn(`[music-party] music source ${source.name} did not stop: ${reasonOf(error)}`);
    }
  }

  throw new MusicError('source-not-stopped');
};

/**
 * Plays each Song from the first Music source that works, in the order of `musicSources`. Only one source plays at a
 * time: the next one starts only after the last one stopped, else `play` throws `source-not-stopped`. When every source
 * fails, `play` throws the first problem that is not `song-unavailable`, else `song-unavailable`. An unexpected error of a
 * source counts as `failed`, because its text can hold the path of the Song file. The calls must not overlap. A command
 * goes to the source that plays. When none is known to play, it goes to every source that may still play a song from
 * before the server start.
 */
export const createSourcePlayer = (musicSources: readonly MusicSource[]): SourcePlayer => {
  const maybePlayingSinceBeforeStart = new Set(musicSources);
  let playing: MusicSource | undefined;

  const stopOthers = async (next: MusicSource): Promise<void> => {
    for (const source of [...maybePlayingSinceBeforeStart].filter((other) => other !== next)) {
      maybePlayingSinceBeforeStart.delete(source);
      await source
        .stop()
        .catch((error: unknown) =>
          console.warn(`[music-party] music source ${source.name} did not stop: ${reasonOf(error)}`),
        );
    }

    if (playing && playing !== next) {
      await stopFully(playing);
      playing = undefined;
    }
  };

  const command = async (send: (source: MusicSource) => Promise<void>): Promise<void> => {
    for (const source of playing ? [playing] : maybePlayingSinceBeforeStart) {
      await send(source);
    }
  };

  return {
    play: async (sources, getStart) => {
      const sourcesOfSong = musicSources.filter((source) => source.has(sources));
      const errors: unknown[] = [];
      let isCancelled = false;

      for (const source of sourcesOfSong) {
        await stopOthers(source);

        try {
          return await source.play(sources, async () => {
            isCancelled = true;
            const start = await getStart();
            isCancelled = false;
            maybePlayingSinceBeforeStart.delete(source);
            playing = source;

            return start;
          });
        } catch (error) {
          if (isCancelled) {
            throw error;
          }

          const isExpected = error instanceof MusicError;
          errors.push(isExpected ? error : new MusicError('failed'));

          if (sourcesOfSong.length > 1 || !isExpected) {
            console.warn(`[music-party] music source ${source.name} failed: ${reasonOf(error)}`);
          }
        }
      }

      throw errors.find((error) => !isAboutTheSong(error)) ?? new MusicError('song-unavailable');
    },
    pause: () => command((source) => source.pause()),
    resume: (getPercent) => command((source) => source.resume(getPercent)),
    moveToSpeaker: (getPercent) => command((source) => source.moveToSpeaker(getPercent)),
    seekBy: (deltaMs) => command((source) => source.seekBy(deltaMs)),
    setVolume: (getPercent) => command((source) => source.setVolume(getPercent)),
  };
};
