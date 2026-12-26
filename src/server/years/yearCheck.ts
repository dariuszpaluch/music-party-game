import type { SongCollectionFilter } from '../../shared/songs';
import type { AiAnswer, YearCheckStatus, YearCheckStop, YearProvider, YearsCurrent } from '../../shared/years';
import { findFilteredIds } from '../collections/collectionFilter';
import { copySongYears, isReadOnlyError, writeCheckedYear, type CheckedYear } from '../collections/confirmedYear';
import { hasYearStatus, isUnsureYear } from '../collections/songYear';
import { captureError } from '../core/errorTracking';
import type { AiYearClient } from './claudeYears';
import type { MusicBrainzClient } from './musicBrainz';
import { findOriginalYear } from './originalYear';
import { canCheck, type YearCheckSong, type YearCheckSongs } from './yearCheckSongs';

/** `spotifyIds` checks these songs again, also with a result. `collection` takes the songs that wait for a check. */
export type SongChoice = { spotifyIds: string[] } | { collection: SongCollectionFilter };

/** `limit`: how many songs one run asks AI about. */
export type YearAi = { client: AiYearClient; limit: number };

type QueuedSong = YearsCurrent & { isChosen: boolean };

const firstProviderOf = ({ waitsFor }: YearCheckSong, isChosen: boolean): YearProvider | null =>
  isChosen ? 'musicBrainz' : waitsFor;

const LOGGED_WAIT_MS = 60_000;

type Run = {
  state: 'open' | 'stopping' | 'ended';
  queue: QueuedSong[];
  current: QueuedSong | undefined;
  provider: YearProvider | null;
  isRetrying: boolean;
  /** Aborted by a stop: MusicBrainz is not asked again. */
  retries: AbortController;
  copyOnlySongs: number;
  askedSongs: number;
  doneSongs: number;
  stopReason: YearCheckStop | null;
};

const createRun = (songs: Partial<Pick<Run, 'state' | 'queue' | 'provider' | 'copyOnlySongs'>> = {}): Run => ({
  state: 'open',
  queue: [],
  current: undefined,
  provider: null,
  isRetrying: false,
  retries: new AbortController(),
  copyOnlySongs: 0,
  askedSongs: 0,
  doneSongs: 0,
  stopReason: null,
  ...songs,
});

const songsOf = ({ current, queue }: Run): QueuedSong[] => [...(current ? [current] : []), ...queue];

const withoutSong = (queue: QueuedSong[], spotifyId: string): QueuedSong[] =>
  queue.filter((song) => song.spotifyId !== spotifyId);

type FoundYears = { originalYear: number | undefined; aiAnswer: AiAnswer | undefined };

const toCheckedYear = (year: number, { originalYear, aiAnswer }: FoundYears): CheckedYear => {
  if (originalYear !== undefined && (originalYear === year || originalYear === aiAnswer)) {
    return {
      lookedUpYear: year,
      year: originalYear,
      yearStatus: 'auto-confirmed',
      proposedMusicBrainz: undefined,
      proposedAi: aiAnswer,
    };
  }

  return {
    lookedUpYear: year,
    year,
    yearStatus: 'to-confirm',
    proposedMusicBrainz: originalYear,
    proposedAi: aiAnswer,
  };
};

class CheckStopped extends Error {
  constructor(
    readonly reason: YearCheckStop,
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
  }
}

/** The host pressed stop while the song waited for a new try at MusicBrainz. Not a failure. */
class LookUpDropped extends Error {}

const messagesOf = (error: unknown): string => {
  if (!(error instanceof Error)) {
    return String(error);
  }

  return error.cause === undefined ? error.message : `${error.message}: ${messagesOf(error.cause)}`;
};

/** It writes every result into the collection files and keeps none in memory. */
export const createYearCheck = ({
  dir,
  client,
  ai,
  yearCheckSongs,
}: {
  dir: string;
  client: MusicBrainzClient;
  /** None: the check uses MusicBrainz only. */
  ai?: YearAi;
  /** The songs of `dir`. */
  yearCheckSongs: YearCheckSongs;
}) => {
  let run = createRun({ state: 'ended' });
  let nextRun: Run | undefined;
  let stopCount = 0;

  const status = async (): Promise<{ job: YearCheckStatus }> => {
    const { songs, waitingIds, unevenSongs } = await yearCheckSongs.cached();
    const checked = songs.filter(hasYearStatus);
    const { current } = run;
    const shownRun = nextRun ?? run;

    return {
      job: {
        running: run.state !== 'ended',
        done: checked.length,
        total: songs.length,
        left: new Set([...waitingIds, ...unevenSongs]).size,
        unsure: checked.filter(isUnsureYear).length,
        stopped: shownRun.stopReason,
        current: current ? { spotifyId: current.spotifyId, title: current.title, artist: current.artist } : null,
        provider: run.provider,
        isRetrying: run.isRetrying,
        queued: shownRun.queue.map(({ spotifyId }) => spotifyId),
        run: { done: shownRun.doneSongs, left: shownRun.copyOnlySongs + songsOf(shownRun).length },
      },
    };
  };

  const findOpenRun = (): Run | undefined => nextRun ?? (run.state === 'open' ? run : undefined);

  const findIdsInOpenRun = (): Set<string> => {
    const openRun = findOpenRun();

    return new Set(openRun ? songsOf(openRun).map(({ spotifyId }) => spotifyId) : []);
  };

  const findSongsToCheck = async (): Promise<ReadonlySet<string>> => {
    const { waitingIds, unevenSongs } = await yearCheckSongs.cached();
    const idsInRun = findIdsInOpenRun();

    return new Set([...waitingIds.filter((id) => !idsInRun.has(id)), ...(findOpenRun() ? [] : unevenSongs)]);
  };

  const save = async <T>(write: Promise<T>): Promise<T> => {
    try {
      return await write;
    } catch (cause) {
      throw new CheckStopped(isReadOnlyError(cause) ? 'collections-read-only' : 'year-not-written', cause);
    } finally {
      yearCheckSongs.dropCache();
    }
  };

  const lookUp = async ({ title, artist }: YearCheckSong): Promise<number | undefined> => {
    run.provider = 'musicBrainz';

    try {
      const recordings = await client.searchRecordings(title, artist, {
        signal: run.retries.signal,
        onRetry: ({ error, waitMs }) => {
          run.isRetrying = true;

          if (waitMs >= LOGGED_WAIT_MS) {
            const minutes = Math.round(waitMs / 60_000);
            console.error(`[music-party] MusicBrainz fails, next try in ${minutes} min:`, messagesOf(error));
          }
        },
      });

      return findOriginalYear({ title, artist }, recordings);
    } catch (cause) {
      throw run.retries.signal.aborted ? new LookUpDropped() : new CheckStopped('look-up-failed', cause);
    } finally {
      run.isRetrying = false;
    }
  };

  const askAi = async ({ client: aiClient }: YearAi, { title, artist }: YearCheckSong): Promise<AiAnswer> => {
    run.provider = 'ai';
    run.askedSongs += 1;

    try {
      return await aiClient.findYear({ title, artist });
    } catch (cause) {
      throw new CheckStopped('ai-failed', cause);
    }
  };

  const findSongStillToCheck = async ({ spotifyId, isChosen }: QueuedSong): Promise<YearCheckSong | undefined> => {
    const { songs } = await yearCheckSongs.readFresh();

    return songs.find((song) => song.spotifyId === spotifyId && canCheck(song) && (isChosen || song.waitsFor !== null));
  };

  const checkSong = async (queued: QueuedSong, song: YearCheckSong): Promise<void> => {
    const { spotifyId, year } = song;
    const needsOnlyAi = firstProviderOf(song, queued.isChosen) === 'ai';
    const originalYear = needsOnlyAi ? song.proposedMusicBrainz : await lookUp(song);
    const wasConfirmedByHost = run.current !== queued;

    if (wasConfirmedByHost) {
      return;
    }

    const saveYear = (aiAnswer?: AiAnswer): Promise<boolean> =>
      save(writeCheckedYear(dir, spotifyId, toCheckedYear(year, { originalYear, aiAnswer })));

    if (!ai || originalYear === year || run.state === 'stopping') {
      await saveYear();

      return;
    }

    if (run.askedSongs >= ai.limit) {
      await saveYear();

      throw new CheckStopped('ai-limit-reached', `One run asks AI about at most ${ai.limit} songs`);
    }

    await saveYear(await askAi(ai, song));
  };

  const takeNext = (): QueuedSong | undefined => {
    run.current = run.queue.shift();

    return run.current;
  };

  const logStop = (error: unknown, reason: YearCheckStop): void => {
    const isWriteError = reason === 'collections-read-only' || reason === 'year-not-written';
    const cause = error instanceof CheckStopped ? error.cause : error;
    console.error('[music-party] Year check stopped:', isWriteError ? cause : messagesOf(cause));

    if (reason === 'ai-limit-reached') {
      return;
    }

    // The error of the AI client can hold the headers of the request, so only its messages go out.
    const report = error instanceof CheckStopped ? new Error(`Year check stopped: ${reason}`) : error;
    captureError(report, { reason, cause: messagesOf(cause), spotifyId: run.current?.spotifyId });
  };

  const work = async (newRun: Run): Promise<void> => {
    run = newRun;
    nextRun = undefined;

    try {
      let queued = takeNext();
      await save(copySongYears(dir));
      run.doneSongs += run.copyOnlySongs;
      run.copyOnlySongs = 0;

      while (queued) {
        const song = await findSongStillToCheck(queued);

        if (song) {
          await checkSong(queued, song);
          run.doneSongs += run.current === queued ? 1 : 0;
        }

        queued = takeNext();
      }
    } catch (error) {
      if (!(error instanceof LookUpDropped)) {
        run.stopReason = error instanceof CheckStopped ? error.reason : 'look-up-failed';
        logStop(error, run.stopReason);
      }
    }

    run = { ...run, state: 'ended', queue: [], current: undefined, provider: null, copyOnlySongs: 0 };

    if (nextRun) {
      void work(nextRun);
    }
  };

  const start = async (choice: SongChoice): Promise<void> => {
    const stopCountBeforeRead = stopCount;
    yearCheckSongs.dropCache();
    const list = await yearCheckSongs.cached();

    if (stopCountBeforeRead !== stopCount) {
      return;
    }

    const chosenIds = 'spotifyIds' in choice ? choice.spotifyIds : undefined;
    const filteredIds = findFilteredIds(list, 'collection' in choice ? choice.collection : 'all');
    const openRun = findOpenRun();
    const idsInRun = findIdsInOpenRun();
    const checkable = new Map(list.songs.filter(canCheck).map((song) => [song.spotifyId, song]));
    const wanted = chosenIds ? [...new Set(chosenIds)] : list.waitingIds.filter((id) => filteredIds.has(id));
    const queue = wanted
      .filter((id) => checkable.has(id) && !idsInRun.has(id))
      .map((id) => checkable.get(id)!)
      .map(({ spotifyId, title, artist }) => ({ spotifyId, title, artist, isChosen: chosenIds !== undefined }));

    if (openRun) {
      openRun.queue.push(...queue);

      return;
    }

    const takenIds = new Set(chosenIds ?? filteredIds);
    const queuedIds = new Set(queue.map(({ spotifyId }) => spotifyId));
    const copyOnlySongs = list.unevenSongs.filter((id) => takenIds.has(id) && !queuedIds.has(id)).length;
    const hasWork = queue.length > 0 || list.unevenSongs.some((id) => filteredIds.has(id));
    const firstSong = queue[0] && checkable.get(queue[0].spotifyId);
    const provider = firstSong ? firstProviderOf(firstSong, chosenIds !== undefined) : null;
    const newRun = createRun({ queue, provider, copyOnlySongs });

    if (run.state === 'stopping') {
      nextRun = hasWork ? newRun : undefined;

      return;
    }

    if (hasWork) {
      void work(newRun);
    } else {
      run = { ...newRun, state: 'ended' };
    }
  };

  return {
    status,
    /**
     * Adds the songs to the current run. After `stop` it makes a new run, which waits for the song in progress. A `stop`
     * before it resolves cancels it: it takes no song.
     */
    start,
    /**
     * A request in progress still gives its result, but no new question goes to AI. A song that waits for a new try at
     * MusicBrainz gets no result.
     */
    stop: (): void => {
      stopCount += 1;
      nextRun = undefined;
      run.queue = [];
      run.retries.abort();

      if (run.state === 'open') {
        run.state = 'stopping';
      }
    },
    /** The Spotify ids of the songs that a check of all Collections would take now, without those of the current run. */
    findSongsToCheck,
    /** Call after the host confirmed the year: takes the song out of the queue, or drops its check in progress. */
    forget: (spotifyId: string): void => {
      run.queue = withoutSong(run.queue, spotifyId);

      if (nextRun) {
        nextRun.queue = withoutSong(nextRun.queue, spotifyId);
      }

      if (run.current?.spotifyId === spotifyId) {
        run.current = undefined;
      }

      yearCheckSongs.dropCache();
    },
  };
};

export type YearCheck = ReturnType<typeof createYearCheck>;
