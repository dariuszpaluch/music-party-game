import type { SongCollectionFilter } from '../../shared/songs';
import type { AiAnswer, YearCheckStatus, YearCheckStop, YearProvider, YearsCurrent } from '../../shared/years';
import { findFilteredCollections, type PickedCollections } from '../collections/collectionFilter';
import { copySongYears, isReadOnlyError, writeCheckedYear, type CheckedYear } from '../collections/confirmedYear';
import type { CollectionFileRow } from '../collections/parseCsv';
import { hasYearStatus, isUnsureYear } from '../collections/songYear';
import { captureError } from '../core/errorTracking';
import type { AiYearClient } from './claudeYears';
import type { MusicBrainzClient } from './musicBrainz';
import { findOriginalYear } from './originalYear';

const SONGS_TTL_MS = 60_000;

/** `spotifyIds` checks these songs again, also with a result. `collection` takes the songs that wait for a check. */
export type SongChoice = { spotifyIds: string[] } | { collection: SongCollectionFilter };

type SongToCheck = CollectionFileRow & { year: number };

type SongList = PickedCollections & { songs: SongToCheck[]; unevenSongs: string[] };

const canCheck = ({ yearStatus }: SongToCheck): boolean => yearStatus !== 'confirmed';

const findFilteredIds = (list: SongList, filter: SongCollectionFilter): Set<string> =>
  new Set(findFilteredCollections(list, filter).flatMap(({ rows }) => rows.map(({ spotifyId }) => spotifyId)));

/** `limit`: how many songs one run asks AI about. */
export type YearAi = { client: AiYearClient; limit: number };

type QueuedSong = YearsCurrent & { isChosen: boolean };

type Run = {
  state: 'open' | 'stopping' | 'ended';
  queue: QueuedSong[];
  current: QueuedSong | undefined;
  provider: YearProvider | null;
  isRetrying: boolean;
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
  catalog,
}: {
  dir: string;
  client: MusicBrainzClient;
  /** None: the check uses MusicBrainz only. */
  ai?: YearAi;
  /** Reads the files of `dir` again at each call. */
  catalog: () => Promise<
    PickedCollections & { unevenSongs: string[]; skippedConfirmed: string[]; disputedSongs: string[] }
  >;
}) => {
  const loggedSongs = new Set<string>();
  let run = createRun({ state: 'ended' });
  let nextRun: Run | undefined;
  let stopCount = 0;

  const isWaitingForAi = ({ yearStatus, proposedAi }: SongToCheck): boolean =>
    ai !== undefined && yearStatus === 'to-confirm' && proposedAi === undefined;

  const firstProviderOf = (song: SongToCheck, isChosen: boolean): YearProvider =>
    !isChosen && isWaitingForAi(song) ? 'ai' : 'musicBrainz';

  const isWaitingForCheck = (song: SongToCheck): boolean => !hasYearStatus(song) || isWaitingForAi(song);

  let cached: { at: number; list: SongList } | undefined;
  let fileChanges = 0;

  const dropCachedSongs = (): void => {
    cached = undefined;
    fileChanges += 1;
  };

  const logOnce = (spotifyIds: string[], reason: string): void =>
    spotifyIds
      .filter((spotifyId) => !loggedSongs.has(spotifyId))
      .forEach((spotifyId) => {
        loggedSongs.add(spotifyId);
        console.error(`[music-party] The Year check leaves out the song ${spotifyId}: ${reason}`);
      });

  const readSongs = async (): Promise<SongList> => {
    const { collections, picked, unevenSongs, skippedConfirmed, disputedSongs } = await catalog();
    const leftOut = new Set(skippedConfirmed);
    logOnce(skippedConfirmed, 'its `confirmed` row has a year that is not four digits. Correct the year in the CSV.');
    logOnce(disputedSongs, 'its `confirmed` rows have different years. Save the right year in the Song list.');
    const byId = new Map<string, SongToCheck>();
    collections
      .filter((collection) => collection.available)
      .forEach(({ rows }) =>
        rows.forEach((row) => {
          const { spotifyId, title, artist, year } = row;
          const isLookedUpByGame = !title || !artist || year === undefined;

          if (isLookedUpByGame || leftOut.has(spotifyId) || byId.has(spotifyId)) {
            return;
          }

          byId.set(spotifyId, { ...row, year });
        }),
      );

    return { collections, picked, songs: [...byId.values()], unevenSongs };
  };

  const songList = async (): Promise<SongList> => {
    if (cached && Date.now() - cached.at < SONGS_TTL_MS) {
      return cached.list;
    }

    const changesBeforeRead = fileChanges;
    const list = await readSongs();

    if (changesBeforeRead !== fileChanges) {
      return songList();
    }

    cached = { at: Date.now(), list };

    return list;
  };

  const status = async (): Promise<{ job: YearCheckStatus }> => {
    const { songs, unevenSongs } = await songList();
    const checked = songs.filter(hasYearStatus);
    const waiting = songs.filter(isWaitingForCheck).map(({ spotifyId }) => spotifyId);
    const { current } = run;
    const shownRun = nextRun ?? run;

    return {
      job: {
        running: run.state !== 'ended',
        done: checked.length,
        total: songs.length,
        left: new Set([...waiting, ...unevenSongs]).size,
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
    const { songs, unevenSongs } = await songList();
    const idsInRun = findIdsInOpenRun();
    const waiting = songs.filter(isWaitingForCheck).map(({ spotifyId }) => spotifyId);

    return new Set([...waiting.filter((id) => !idsInRun.has(id)), ...(findOpenRun() ? [] : unevenSongs)]);
  };

  const save = async <T>(write: Promise<T>): Promise<T> => {
    try {
      return await write;
    } catch (cause) {
      throw new CheckStopped(isReadOnlyError(cause) ? 'collections-read-only' : 'year-not-written', cause);
    } finally {
      dropCachedSongs();
    }
  };

  const lookUp = async ({ title, artist }: SongToCheck): Promise<number | undefined> => {
    run.provider = 'musicBrainz';

    try {
      const recordings = await client.searchRecordings(title, artist, {
        onRetry: () => {
          run.isRetrying = true;
        },
      });

      return findOriginalYear({ title, artist }, recordings);
    } catch (cause) {
      throw new CheckStopped('look-up-failed', cause);
    } finally {
      run.isRetrying = false;
    }
  };

  const askAi = async ({ client: aiClient }: YearAi, { title, artist }: SongToCheck): Promise<AiAnswer> => {
    run.provider = 'ai';
    run.askedSongs += 1;

    try {
      return await aiClient.findYear({ title, artist });
    } catch (cause) {
      throw new CheckStopped('ai-failed', cause);
    }
  };

  const findSongStillToCheck = async ({ spotifyId, isChosen }: QueuedSong): Promise<SongToCheck | undefined> => {
    const { songs } = await readSongs();

    return songs.find(
      (song) => song.spotifyId === spotifyId && canCheck(song) && (isChosen || isWaitingForCheck(song)),
    );
  };

  const checkSong = async (queued: QueuedSong, song: SongToCheck): Promise<void> => {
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
      run.stopReason = error instanceof CheckStopped ? error.reason : 'look-up-failed';
      logStop(error, run.stopReason);
    }

    run = { ...run, state: 'ended', queue: [], current: undefined, provider: null, copyOnlySongs: 0 };

    if (nextRun) {
      void work(nextRun);
    }
  };

  const start = async (choice: SongChoice): Promise<void> => {
    const stopCountBeforeRead = stopCount;
    dropCachedSongs();
    const list = await songList();

    if (stopCountBeforeRead !== stopCount) {
      return;
    }

    const chosenIds = 'spotifyIds' in choice ? choice.spotifyIds : undefined;
    const filteredIds = findFilteredIds(list, 'collection' in choice ? choice.collection : 'all');
    const openRun = findOpenRun();
    const idsInRun = findIdsInOpenRun();
    const checkable = new Map(list.songs.filter(canCheck).map((song) => [song.spotifyId, song]));
    const waiting = [...checkable.values()].filter(isWaitingForCheck).map(({ spotifyId }) => spotifyId);
    const wanted = chosenIds ? [...new Set(chosenIds)] : waiting.filter((id) => filteredIds.has(id));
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
    /** The song in progress still gets its result, but no new question goes to AI. */
    stop: (): void => {
      stopCount += 1;
      nextRun = undefined;
      run.queue = [];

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

      dropCachedSongs();
    },
  };
};

export type YearCheck = ReturnType<typeof createYearCheck>;
