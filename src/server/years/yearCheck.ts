import type { SongCollectionFilter } from '../../shared/songs';
import {
  YEAR_PROVIDERS,
  type YearCheckStatus,
  type YearCheckStop,
  type YearProvider,
  type YearProviderWork,
} from '../../shared/years';
import { findFilteredIds } from '../collections/collectionFilter';
import { copySongYears, isReadOnlyError, writeCheckedYear } from '../collections/confirmedYear';
import {
  compareInListOrder,
  findGameYear,
  hasYearStatus,
  hasOnlyAiAnswer,
  isUnsureYear,
} from '../collections/songYear';
import type { KvDocument } from '../core';
import { captureError } from '../core/errorTracking';
import type { AiYearClient } from './claudeYears';
import type { MusicBrainzClient } from './musicBrainz';
import { findOriginalYear } from './originalYear';
import type { SavedYearCheck } from './savedYearCheck';
import {
  findOutcome,
  isSameSong,
  toCheckedYear,
  toAiOnlyYear,
  toSongInRun,
  withKnownAnswers,
  withSavedAi,
  type SongInRun,
  type SongOutcome,
} from './songInRun';
import { canCheck, type YearCheckSong, type YearCheckSongList, type YearCheckSongs } from './yearCheckSongs';

/** `spotifyIds` checks these songs again, in this order, also with a result. `collection` takes the songs that wait for a check. */
export type SongChoice = { spotifyIds: string[] } | { collection: SongCollectionFilter };

/**
 * `waitingIds`: those of the songs that still wait for a check, in this order. `askedSongs`: how many questions to AI
 * count already. `missedByAi`: the songs that keep the answer of MusicBrainz from the run that left them out.
 */
type StartChoice =
  | SongChoice
  | { spotifyIds?: string[]; waitingIds: string[]; askedSongs?: number; missedByAi?: Run['missedByAi'] };

/** `limit`: how many songs one run asks AI about. */
export type YearAi = { client: AiYearClient; limit: number };

const LOGGED_WAIT_MS = 60_000;

/** `isClosed`: the provider gets no more questions in this run. `saving`: its answer is on the way to the files. */
type Worker = {
  step: 'idle' | 'asking' | 'retrying' | 'saving';
  spotifyId: string | undefined;
  isClosed: boolean;
};

type Run = {
  state: 'open' | 'stopping' | 'ended';
  /** By Spotify id, in the order of the check: the songs that the host chose are first. A song leaves when it is settled, saved or given up. */
  songs: Map<string, SongInRun>;
  workers: Record<YearProvider, Worker>;
  /** False during the copy step: no worker may start. */
  isCopied: boolean;
  /** The files cannot be read or written: no result is saved any more. */
  isBroken: boolean;
  isAiLimitReached: boolean;
  /** The songs that got no question to AI because of the limit, by Spotify id. */
  missedByAi: Map<string, SongInRun>;
  /** The run ends when the last one ends. */
  openTasks: number;
  /** Aborted to end the wait for a new try at MusicBrainz. Each question has a new one. */
  retries: AbortController;
  copyOnlySongs: number;
  askedSongs: number;
  doneSongs: number;
  stopReason: YearCheckStop | null;
};

const createWorker = (isClosed: boolean): Worker => ({
  step: 'idle',
  spotifyId: undefined,
  isClosed,
});

const createRun = ({
  state = 'open',
  songs = [],
  copyOnlySongs = 0,
  askedSongs = 0,
  hasAi,
}: {
  state?: Run['state'];
  songs?: SongInRun[];
  copyOnlySongs?: number;
  askedSongs?: number;
  hasAi: boolean;
}): Run => ({
  state,
  songs: new Map(songs.map((song) => [song.spotifyId, song])),
  workers: { musicBrainz: createWorker(false), ai: createWorker(!hasAi) },
  isCopied: false,
  isBroken: false,
  isAiLimitReached: false,
  missedByAi: new Map(),
  openTasks: 0,
  retries: new AbortController(),
  copyOnlySongs,
  askedSongs,
  doneSongs: 0,
  stopReason: null,
});

const queuedIdsOf = ({ songs, workers }: Run): string[] =>
  [...songs.values()]
    .filter(({ isBeingWritten }) => !isBeingWritten)
    .map(({ spotifyId }) => spotifyId)
    .filter((spotifyId) => YEAR_PROVIDERS.every((provider) => workers[provider].spotifyId !== spotifyId));

const workOf = ({ songs, workers }: Run, provider: YearProvider): YearProviderWork => {
  const { step, spotifyId } = workers[provider];
  const song = spotifyId === undefined ? undefined : songs.get(spotifyId);

  return {
    state: step === 'saving' ? 'asking' : step,
    current: song ? { spotifyId: song.spotifyId, title: song.title, artist: song.artist } : null,
  };
};

class WriteFailed extends Error {
  constructor(
    readonly reason: YearCheckStop,
    readonly spotifyId: string | undefined,
    cause: unknown,
  ) {
    super('The Year check cannot write the files', { cause });
  }
}

const messagesOf = (error: unknown): string => {
  if (!(error instanceof Error)) {
    return String(error);
  }

  return error.cause === undefined ? error.message : `${error.message}: ${messagesOf(error.cause)}`;
};

/**
 * One worker asks MusicBrainz and one asks AI, at the same time. The first answer that confirms the year of a song
 * settles it. The files get every result, and also an AI answer that still waits for MusicBrainz.
 */
export const createYearCheck = ({
  dir,
  client,
  ai,
  yearCheckSongs,
  saved,
}: {
  dir: string;
  client: MusicBrainzClient;
  /** None: the check uses MusicBrainz only. */
  ai?: YearAi;
  /** The songs of `dir`. */
  yearCheckSongs: YearCheckSongs;
  /** Keeps the open run over a server restart. */
  saved: Pick<KvDocument<SavedYearCheck>, 'get' | 'set'>;
}) => {
  const hasAi = ai !== undefined;
  let run = createRun({ state: 'ended', hasAi });
  let nextRun: Run | undefined;
  let stopCount = 0;
  let isSuspended = false;

  const status = async (): Promise<{ job: YearCheckStatus }> => {
    const { songs, waitingIds, unevenSongs } = await yearCheckSongs.cached();
    const checked = songs.filter((song) => hasYearStatus(song) && !hasOnlyAiAnswer(song));
    const shownRun = nextRun ?? run;

    return {
      job: {
        running: run.state !== 'ended',
        done: checked.length,
        total: songs.length,
        left: new Set([...waitingIds, ...unevenSongs]).size,
        unsure: songs.filter(isUnsureYear).length,
        stopped: shownRun.stopReason,
        reachedAiLimit: findReachedAiLimit(shownRun),
        providers: { musicBrainz: workOf(run, 'musicBrainz'), ai: workOf(run, 'ai') },
        queued: queuedIdsOf(shownRun),
        run: { done: shownRun.doneSongs, left: shownRun.copyOnlySongs + shownRun.songs.size },
      },
    };
  };

  const findReachedAiLimit = ({ isAiLimitReached, missedByAi, state, songs }: Run): number | null => {
    const canUseAi =
      missedByAi.size > 0 || (state === 'open' && [...songs.values()].some((song) => song.ai === undefined));

    return ai && ai.limit > 0 && isAiLimitReached && canUseAi ? ai.limit : null;
  };

  const findOpenRun = (): Run | undefined => nextRun ?? (run.state === 'open' ? run : undefined);

  const saveRun = async (): Promise<void> => {
    if (isSuspended) {
      return;
    }

    const openRun = findOpenRun();
    const songs = [...(openRun?.songs.values() ?? [])];
    const idsOf = (isChosen: boolean): string[] =>
      songs.filter((song) => song.isChosen === isChosen).map(({ spotifyId }) => spotifyId);

    await saved
      .set(openRun ? { chosenIds: idsOf(true), waitingIds: idsOf(false), askedSongs: openRun.askedSongs } : null)
      .catch((error: unknown) => console.error('[music-party] The Year check is not saved:', messagesOf(error)));
  };

  const findSongsToCheck = async (): Promise<ReadonlySet<string>> => {
    const { waitingIds, unevenSongs } = await yearCheckSongs.cached();
    const openRun = findOpenRun();

    return new Set([...waitingIds.filter((id) => !openRun?.songs.has(id)), ...(openRun ? [] : unevenSongs)]);
  };

  const save = async <T>(write: Promise<T>, spotifyId?: string): Promise<T> => {
    try {
      return await write;
    } catch (cause) {
      throw new WriteFailed(isReadOnlyError(cause) ? 'collections-read-only' : 'year-not-written', spotifyId, cause);
    } finally {
      yearCheckSongs.dropCache();
    }
  };

  const setWorker = (provider: YearProvider, change: Partial<Worker>): void => {
    run.workers[provider] = { ...run.workers[provider], ...change };
  };

  const logProviderStop = (reason: YearCheckStop, error: unknown, spotifyId: string): void => {
    console.error('[music-party] Year check stopped:', messagesOf(error));
    captureError(new Error(`Year check stopped: ${reason}`), { reason, cause: messagesOf(error), spotifyId });
  };

  const closeProvider = (provider: YearProvider, reason: YearCheckStop): void => {
    setWorker(provider, { isClosed: true });
    run.stopReason ??= reason;
  };

  const breakRun = (error: unknown): void => {
    if (run.isBroken) {
      return;
    }

    const isWriteError = error instanceof WriteFailed;
    const reason = isWriteError ? error.reason : 'look-up-failed';
    const cause = isWriteError ? error.cause : error;
    run.isBroken = true;
    run.state = 'stopping';
    run.stopReason = reason;
    run.retries.abort();
    console.error('[music-party] Year check stopped:', isWriteError ? cause : messagesOf(cause));
    captureError(isWriteError ? new Error(`Year check stopped: ${reason}`) : error, {
      reason,
      cause: messagesOf(cause),
      spotifyId: isWriteError ? error.spotifyId : undefined,
    });
  };

  const canAnswer = (provider: YearProvider, spotifyId: string): boolean => {
    const { step, isClosed, spotifyId: askedId } = run.workers[provider];
    const isAsked = askedId === spotifyId && (step === 'asking' || step === 'retrying');

    return isAsked || (run.state === 'open' && !isClosed);
  };

  const withFinalAi = (song: SongInRun): SongInRun => withSavedAi(song, canAnswer('ai', song.spotifyId));

  const giveUp = ({ spotifyId }: SongInRun): void => {
    run.songs.delete(spotifyId);
    run.doneSongs += run.state === 'open' ? 1 : 0;
  };

  const writeResult = async (song: SongInRun): Promise<void> => {
    const { spotifyId } = song;

    if (!run.songs.has(spotifyId)) {
      return;
    }

    if (run.isBroken) {
      giveUp(song);

      return;
    }

    await save(writeCheckedYear(dir, spotifyId, toCheckedYear(withFinalAi(song))), spotifyId);
    run.doneSongs += run.songs.delete(spotifyId) ? 1 : 0;
  };

  /** Saves the paid answer. The song stays in the run and waits for MusicBrainz. */
  const writeAiAnswer = async (spotifyId: string): Promise<void> => {
    const song = run.songs.get(spotifyId);
    const aiOnlyYear = song && !song.isBeingWritten && !run.isBroken ? toAiOnlyYear(song) : undefined;

    if (aiOnlyYear) {
      await save(writeCheckedYear(dir, spotifyId, aiOnlyYear), spotifyId);
    }
  };

  const reportAiLimit = (song: SongInRun): void => {
    const missesAiAnswer = song.musicBrainz !== undefined && song.ai === undefined;

    if (!run.isAiLimitReached || run.state !== 'open' || !missesAiAnswer) {
      return;
    }

    run.missedByAi.set(song.spotifyId, song);

    if (run.stopReason === null) {
      run.stopReason = 'ai-limit-reached';
      console.error('[music-party] Year check stopped:', `One run asks AI about at most ${ai?.limit} songs`);
    }
  };

  const endUselessWait = (): void => {
    const isNeeded = [...run.songs.values()].some((song) => !song.isBeingWritten && song.musicBrainz === undefined);

    if (!isNeeded) {
      run.retries.abort();
    }
  };

  const findOutcomeOf = (song: SongInRun): SongOutcome =>
    findOutcome(withFinalAi(song), {
      canAnswer: {
        musicBrainz: canAnswer('musicBrainz', song.spotifyId),
        ai: canAnswer('ai', song.spotifyId),
      },
      hasAi: ai !== undefined && ai.limit > 0,
    });

  /** Writes or gives up every song that no provider can still answer about, or that an answer confirms. */
  const settleSongs = async (): Promise<void> => {
    const toWrite: SongInRun[] = [];

    for (const song of [...run.songs.values()].filter(({ isBeingWritten }) => !isBeingWritten)) {
      const { spotifyId, musicBrainz } = song;
      const outcome = findOutcomeOf(song);

      if (outcome === 'wait') {
        continue;
      }

      if (musicBrainz !== song.year) {
        reportAiLimit(withFinalAi(song));
      }

      if (outcome === 'give-up' || run.isBroken) {
        giveUp(song);
      } else {
        run.songs.set(spotifyId, { ...song, isBeingWritten: true });
        toWrite.push(song);
      }
    }

    endUselessWait();

    for (const song of toWrite) {
      if (findOutcomeOf(song) === 'wait') {
        run.songs.set(song.spotifyId, song);
        startIdleWorkers();
      } else {
        await writeResult(song);
      }
    }
  };

  /** Undefined: the song left the run, or it is settled already. */
  const readSongAgain = async (provider: YearProvider): Promise<SongInRun | undefined> => {
    const { songs } = await yearCheckSongs.readFresh();
    const { spotifyId } = run.workers[provider];
    const song = spotifyId === undefined ? undefined : run.songs.get(spotifyId);

    if (spotifyId === undefined || !song || song.isBeingWritten) {
      return undefined;
    }

    const next = withFile(
      song,
      songs.find((file) => file.spotifyId === spotifyId),
    );
    const isAskedElsewhere = YEAR_PROVIDERS.some(
      (other) => other !== provider && run.workers[other].spotifyId === spotifyId,
    );
    const hasAnswerOrQuestion = song.musicBrainz !== undefined || song.ai !== undefined || isAskedElsewhere;

    if (!next || (hasAnswerOrQuestion && !isSameSong(song, next))) {
      run.songs.delete(spotifyId);

      return undefined;
    }

    run.songs.set(spotifyId, next);

    return next;
  };

  const withFile = (song: SongInRun, file: YearCheckSong | undefined): SongInRun | undefined =>
    file && canCheck(file) && (song.isChosen || file.waitsFor !== null) ? withKnownAnswers(song, file) : undefined;

  const addAnswer = (asked: SongInRun, answer: Partial<Pick<SongInRun, YearProvider>>): void => {
    const song = run.songs.get(asked.spotifyId);

    if (song && !song.isBeingWritten && isSameSong(song, asked)) {
      run.songs.set(song.spotifyId, { ...song, ...answer });
    }
  };

  const askMusicBrainz = async (song: SongInRun): Promise<void> => {
    const { title, artist, spotifyId } = song;
    run.retries = new AbortController();
    const { signal } = run.retries;
    let loggedWaitMs = 0;

    if (run.state !== 'open') {
      run.retries.abort();
    }

    try {
      const recordings = await client.searchRecordings(title, artist, {
        signal,
        onRetry: ({ error, waitMs }) => {
          setWorker('musicBrainz', { step: 'retrying' });

          if (waitMs >= LOGGED_WAIT_MS && waitMs > loggedWaitMs) {
            loggedWaitMs = waitMs;
            const minutes = Math.round(waitMs / 60_000);
            console.error(`[music-party] MusicBrainz fails, next try in ${minutes} min:`, messagesOf(error));
          }
        },
      });

      addAnswer(song, { musicBrainz: findOriginalYear({ title, artist }, recordings) ?? 'no-match' });
    } catch (error) {
      if (!signal.aborted) {
        closeProvider('musicBrainz', 'look-up-failed');
        logProviderStop('look-up-failed', error, spotifyId);
      }
    }
  };

  const askAi = async (song: SongInRun): Promise<void> => {
    if (!ai || run.state !== 'open') {
      return;
    }

    if (run.askedSongs >= ai.limit) {
      run.isAiLimitReached = true;
      setWorker('ai', { isClosed: true });

      return;
    }

    const { title, artist, spotifyId } = song;
    run.askedSongs += 1;
    await saveRun();

    try {
      addAnswer(song, { ai: await ai.client.findYear({ title, artist }) });
    } catch (error) {
      addAnswer(song, { ai: 'failed' });
      closeProvider('ai', 'ai-failed');
      logProviderStop('ai-failed', error, spotifyId);
    }

    await writeAiAnswer(spotifyId);
  };

  const ask: Record<YearProvider, (song: SongInRun) => Promise<void>> = { musicBrainz: askMusicBrainz, ai: askAi };

  const takeNext = (provider: YearProvider): void => {
    const isOpen = run.state === 'open' && !run.workers[provider].isClosed;
    const songs = [...run.songs.values()].filter((song) => !song.isBeingWritten && song[provider] === undefined);
    const next = songs.find(({ musicBrainz }) => provider === 'ai' && musicBrainz !== undefined) ?? songs[0];
    const spotifyId = isOpen ? next?.spotifyId : undefined;
    setWorker(provider, { spotifyId, step: spotifyId === undefined ? 'idle' : 'asking' });
  };

  const work = async (provider: YearProvider): Promise<void> => {
    while (run.workers[provider].spotifyId !== undefined) {
      const song = await readSongAgain(provider);

      if (song && song[provider] === undefined) {
        await ask[provider](song);
      }

      setWorker(provider, { step: 'saving' });
      await settleSongs();
      void saveRun();
      takeNext(provider);
    }
  };

  const freeWorker = (provider: YearProvider): void => setWorker(provider, { spotifyId: undefined, step: 'idle' });

  /** `provider`: the worker that the task runs. */
  const runTask = async (task: () => Promise<void>, provider?: YearProvider): Promise<void> => {
    run.openTasks += 1;

    try {
      await task();
    } catch (error) {
      breakRun(error);
      YEAR_PROVIDERS.filter((other) => other === provider || !run.isCopied).forEach(freeWorker);
      await settleSongs();
    }

    run.openTasks -= 1;

    if (run.openTasks === 0) {
      endRun();
    }
  };

  const isIdle = (provider: YearProvider): boolean => run.workers[provider].step === 'idle';

  const startWorker = (provider: YearProvider): void => {
    if (!isIdle(provider)) {
      void runTask(() => work(provider), provider);
    }
  };

  const startIdleWorkers = (): void => {
    const idleProviders = YEAR_PROVIDERS.filter(isIdle);
    idleProviders.forEach(takeNext);
    idleProviders.forEach(startWorker);
  };

  const copyYears = async (): Promise<void> => {
    await save(copySongYears(dir));
    run.doneSongs += run.copyOnlySongs;
    run.copyOnlySongs = 0;
    const { songs } = await yearCheckSongs.readFresh();
    const files = new Map(songs.map((file) => [file.spotifyId, file]));
    run.songs = new Map(
      [...run.songs.values()].flatMap((song) => {
        const next = withFile(song, files.get(song.spotifyId));

        return next ? [[song.spotifyId, next] as const] : [];
      }),
    );
  };

  const startRun = (newRun: Run): void => {
    run = newRun;
    nextRun = undefined;
    void saveRun();
    YEAR_PROVIDERS.forEach(takeNext);
    void runTask(async () => {
      await copyYears();
      run.isCopied = true;
      const settled = settleSongs();
      YEAR_PROVIDERS.filter(isIdle).forEach(takeNext);
      YEAR_PROVIDERS.forEach(startWorker);
      await settled;
    });
  };

  const endRun = (): void => {
    run = { ...run, state: 'ended', songs: new Map(), copyOnlySongs: 0 };

    if (nextRun) {
      startRun(nextRun);
    } else {
      void saveRun();
    }
  };

  /** Puts the chosen songs before the rest of the run, also those that it has already, but after an earlier choice. */
  const addToRun = (openRun: Run, songs: SongInRun[], chosenIds: readonly string[]): void => {
    const added = new Map(songs.map((song) => [song.spotifyId, song]));

    chosenIds.forEach((id) => {
      const song = openRun.songs.get(id);

      if (song && !song.isChosen) {
        openRun.songs.delete(id);
        added.set(id, { ...song, isChosen: true });
      }
    });

    const addedInOrder = [...chosenIds.flatMap((id) => added.get(id) ?? []), ...songs];
    const all = [...openRun.songs.values(), ...new Set(addedInOrder)];
    const inOrder = [...all.filter(({ isChosen }) => isChosen), ...all.filter(({ isChosen }) => !isChosen)];
    openRun.songs.clear();
    inOrder.forEach((song) => openRun.songs.set(song.spotifyId, song));
    void saveRun();
  };

  const findWaitingIds = (list: YearCheckSongList, choice: StartChoice): string[] => {
    const waitingIds = new Set(list.waitingIds);

    if ('waitingIds' in choice) {
      return choice.waitingIds.filter((id) => waitingIds.has(id));
    }

    if ('spotifyIds' in choice) {
      return [];
    }

    const filteredIds = findFilteredIds(list, choice.collection);

    return list.songs
      .filter(({ spotifyId }) => waitingIds.has(spotifyId) && filteredIds.has(spotifyId))
      .map((song) => ({ spotifyId: song.spotifyId, title: song.title, year: findGameYear(song) ?? song.year }))
      .sort(compareInListOrder)
      .map(({ spotifyId }) => spotifyId);
  };

  const start = async (choice: StartChoice): Promise<void> => {
    const stopCountBeforeRead = stopCount;
    yearCheckSongs.dropCache();
    const list = await yearCheckSongs.cached();

    if (stopCountBeforeRead !== stopCount) {
      return;
    }

    const chosenIds = [...new Set('spotifyIds' in choice ? choice.spotifyIds : [])];
    const filteredIds =
      'waitingIds' in choice
        ? new Set(choice.waitingIds)
        : findFilteredIds(list, 'collection' in choice ? choice.collection : 'all');
    const openRun = findOpenRun();
    const checkable = new Map(list.songs.filter(canCheck).map((song) => [song.spotifyId, song]));
    const chosen = new Set(chosenIds);
    // After a restart, `pending` in the file means that AI answered already.
    const asksAgain = ({ spotifyId, waitsFor }: YearCheckSong): boolean =>
      chosen.has(spotifyId) && !('waitingIds' in choice && waitsFor === 'musicBrainz');

    const findKeptMusicBrainz = (file: YearCheckSong): SongInRun['musicBrainz'] => {
      const missed = 'waitingIds' in choice ? choice.missedByAi?.get(file.spotifyId) : undefined;

      return missed && isSameSong(missed, file) ? missed.musicBrainz : undefined;
    };

    const songs = [...new Set([...chosenIds, ...findWaitingIds(list, choice)])]
      .filter((id) => checkable.has(id) && !openRun?.songs.has(id))
      .map((id) => checkable.get(id)!)
      .map((file) =>
        withKnownAnswers({ ...toSongInRun(file, asksAgain(file)), musicBrainz: findKeptMusicBrainz(file) }, file),
      );

    if (openRun) {
      addToRun(openRun, songs, chosenIds);

      if (openRun === run && run.isCopied) {
        void runTask(settleSongs);
        startIdleWorkers();
      }

      return;
    }

    const isOnlyChosen = 'spotifyIds' in choice && !('waitingIds' in choice);
    const takenIds = isOnlyChosen ? chosen : new Set([...chosenIds, ...filteredIds]);
    const idsToCheck = new Set(songs.map(({ spotifyId }) => spotifyId));
    const copyOnlySongs = list.unevenSongs.filter((id) => takenIds.has(id) && !idsToCheck.has(id)).length;
    const hasWork = songs.length > 0 || list.unevenSongs.some((id) => filteredIds.has(id));
    const askedSongs = 'waitingIds' in choice ? choice.askedSongs : undefined;
    const newRun = createRun({ songs, copyOnlySongs, askedSongs, hasAi });

    if (run.state === 'stopping') {
      nextRun = hasWork ? newRun : undefined;
      void saveRun();

      return;
    }

    if (hasWork) {
      startRun(newRun);
    } else {
      run = { ...newRun, state: 'ended' };
    }
  };

  const askMoreAi = async (): Promise<void> => {
    const limitedRun = run;

    if (nextRun || findReachedAiLimit(limitedRun) === null) {
      return;
    }

    const { missedByAi } = limitedRun;
    const missed = [...missedByAi.values()];
    const waitingIds = missed.map(({ spotifyId }) => spotifyId);
    const finishedIds = waitingIds.filter((id) => !limitedRun.songs.has(id));
    // The file kept the old result of these songs, so they do not wait for a check: they have to be chosen again.
    const chosenIds = missed
      .filter(({ isChosen, hasOldResult }) => isChosen && hasOldResult)
      .map(({ spotifyId }) => spotifyId);
    limitedRun.isAiLimitReached = false;
    limitedRun.missedByAi = new Map();

    if (limitedRun.state === 'open') {
      limitedRun.askedSongs = 0;
      limitedRun.stopReason = limitedRun.stopReason === 'ai-limit-reached' ? null : limitedRun.stopReason;
      setWorker('ai', { isClosed: false });
    }

    await start({ spotifyIds: chosenIds, waitingIds, missedByAi });

    if (run === limitedRun) {
      run.doneSongs -= finishedIds.filter((id) => run.songs.has(id)).length;
    }
  };

  return {
    status,
    /**
     * Call after the host agreed to pay for more questions: AI may ask about as many songs again, first about those that
     * the limit left out. Does nothing when `reachedAiLimit` is null.
     */
    askMoreAi,
    /**
     * Adds the songs to the current run. After `stop` it makes a new run, which waits for the requests in progress. A
     * `stop` before it resolves cancels it: it takes no song.
     */
    start,
    /**
     * The requests in progress still give their results, but no new one starts. A song that waits for a new try at
     * MusicBrainz gets no result of it: the file keeps `pending` when AI answered. A song that MusicBrainz answered and
     * that waits for AI is saved with the AI answer that the file has next to `pending`, or without one. A song with a
     * finished result keeps it until both answered.
     */
    stop: (): void => {
      stopCount += 1;
      nextRun = undefined;

      if (run.state === 'open') {
        run.state = 'stopping';
        run.retries.abort();
        void runTask(settleSongs);
      }

      void saveRun();
    },
    /** Call once after the server start: goes on with the run that the last server left open. */
    resume: async (): Promise<void> => {
      const stopCountBeforeRead = stopCount;
      const left = await saved.get();

      if (left && !isSuspended && stopCountBeforeRead === stopCount) {
        await start({ spotifyIds: left.chosenIds, waitingIds: left.waitingIds, askedSongs: left.askedSongs });
      }
    },
    /** Ends the run like `stop`, but the next server goes on with it. */
    suspend: (): void => {
      isSuspended = true;
      nextRun = undefined;

      if (run.state === 'open') {
        run.state = 'stopping';
        run.retries.abort();
      }
    },
    /** The Spotify ids of the songs that a check of all Collections would take now, without those of the current run. */
    findSongsToCheck,
    /** Call after the host confirmed the year: takes the song out of the check, also when a request about it runs. */
    forget: (spotifyId: string): void => {
      run.songs.delete(spotifyId);
      run.missedByAi.delete(spotifyId);
      nextRun?.songs.delete(spotifyId);
      endUselessWait();
      yearCheckSongs.dropCache();
    },
  };
};

export type YearCheck = ReturnType<typeof createYearCheck>;
