import express from 'express';
import { z } from 'zod';

import type { SongCollectionFilter } from '../../shared/songs';
import type { AiAnswer, YearCheckStop, YearsStatus } from '../../shared/years';
import {
  collectionFilterSchema,
  findFilteredCollections,
  type PickedCollections,
} from '../collections/collectionFilter';
import { copySongYears, isReadOnlyError, writeCheckedYear, type CheckedYear } from '../collections/confirmedYear';
import type { CollectionFileRow } from '../collections/parseCsv';
import { isUnsureYear } from '../collections/songYear';
import { parseWith } from '../core';
import type { AiYearClient } from './claudeYears';
import type { MusicBrainzClient } from './musicBrainz';
import { findOriginalYear } from './originalYear';

const SONGS_TTL_MS = 60_000;

const checkSchema = z.union([
  z.strictObject({ spotifyIds: z.array(z.string().max(40)).max(5_000) }),
  z.strictObject({ collection: collectionFilterSchema.default('all') }),
]);

type SongChoice = z.infer<typeof checkSchema>;

type SongToCheck = CollectionFileRow & { year: number };

type SongList = PickedCollections & { songs: SongToCheck[]; unevenSongs: string[] };

const canCheck = ({ yearStatus }: SongToCheck): boolean => yearStatus !== 'confirmed';

const findFilteredIds = (list: SongList, filter: SongCollectionFilter): Set<string> =>
  new Set(findFilteredCollections(list, filter).flatMap(({ rows }) => rows.map(({ spotifyId }) => spotifyId)));

const isChecked = ({ yearStatus }: SongToCheck): boolean => yearStatus !== undefined;

/** `limit`: how many songs one run asks AI about. */
export type YearAi = { client: AiYearClient; limit: number };

/** `saved`: asks only AI, and compares its answer with the Proposed year of the file. */
type QueuedSong = SongToCheck & { musicBrainzYear: 'look-up' | 'saved' };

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

/** The Year check. It writes every result into the collection files and keeps none in memory. */
export const createYears = ({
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
  catalog: () => Promise<PickedCollections & { unevenSongs: string[]; skippedConfirmed: string[] }>;
}) => {
  const loggedSongs = new Set<string>();
  let running: Promise<void> | undefined;
  let stopped: YearCheckStop | null = null;
  const queue: QueuedSong[] = [];
  let current: QueuedSong | undefined;
  let hasStopRequest = false;
  let askedInRun = 0;
  let doneInRun = 0;
  /** The songs of the run that need only the copy step. */
  let copiesInRun = 0;
  /** The song in progress of a stopped run. It is not a song of the run that the host started after the stop. */
  let songOfStoppedRun: QueuedSong | undefined;

  const waitsForAi = ({ yearStatus, proposedAi }: SongToCheck): boolean =>
    ai !== undefined && yearStatus === 'to-confirm' && proposedAi === undefined;

  const waitsForCheck = (song: SongToCheck): boolean => !isChecked(song) || waitsForAi(song);

  let cached: { at: number; list: SongList } | undefined;
  let fileChanges = 0;

  const dropCachedSongs = (): void => {
    cached = undefined;
    fileChanges += 1;
  };

  const logOnce = (skippedConfirmed: string[]): void =>
    skippedConfirmed
      .filter((spotifyId) => !loggedSongs.has(spotifyId))
      .forEach((spotifyId) => {
        loggedSongs.add(spotifyId);
        console.error(
          `[music-party] The Year check leaves out the song ${spotifyId}: its \`confirmed\` row has a year that is not four digits. Correct the year in the CSV.`,
        );
      });

  const readSongs = async (): Promise<SongList> => {
    const { collections, picked, unevenSongs, skippedConfirmed } = await catalog();
    const leftOut = new Set(skippedConfirmed);
    logOnce(skippedConfirmed);
    const byId = new Map<string, SongToCheck>();
    collections
      .filter((collection) => collection.available)
      .forEach(({ rows }) =>
        rows.forEach((row) => {
          const { spotifyId, title, artist, year } = row;
          const gameLooksItUp = !title || !artist || year === undefined;

          if (gameLooksItUp || leftOut.has(spotifyId) || byId.has(spotifyId)) {
            return;
          }

          byId.set(spotifyId, { ...row, year });
        }),
      );

    return { collections, picked, songs: [...byId.values()], unevenSongs };
  };

  /** Reads the files again when one changed during the read, so the list always agrees with the state of the run. */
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

  const status = async (): Promise<YearsStatus> => {
    const { songs, unevenSongs } = await songList();
    const checkable = songs.filter(canCheck);
    const checked = checkable.filter(isChecked);
    const waiting = checkable.filter(waitsForCheck).map(({ spotifyId }) => spotifyId);

    return {
      job: {
        running: running !== undefined,
        done: checked.length,
        total: checkable.length,
        left: new Set([...waiting, ...unevenSongs]).size,
        unsure: checked.filter(isUnsureYear).length,
        stopped,
        current: current ? { spotifyId: current.spotifyId, title: current.title, artist: current.artist } : null,
        queued: queue.map(({ spotifyId }) => spotifyId),
        run: { done: doneInRun, left: copiesInRun + queue.length + (current && current !== songOfStoppedRun ? 1 : 0) },
      },
    };
  };

  const findIdsInRun = (): Set<string> =>
    new Set([...(current ? [current] : []), ...queue].map(({ spotifyId }) => spotifyId));

  const findSongsToCheck = async (): Promise<ReadonlySet<string>> => {
    const { songs, unevenSongs } = await songList();
    const waiting = songs.filter(waitsForCheck).map(({ spotifyId }) => spotifyId);
    const idsInRun = findIdsInRun();

    return new Set([...waiting.filter((id) => !idsInRun.has(id)), ...(running ? [] : unevenSongs)]);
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
    try {
      return findOriginalYear({ title, artist }, await client.searchRecordings(title, artist));
    } catch (cause) {
      throw new CheckStopped('look-up-failed', cause);
    }
  };

  const askAi = async ({ client: aiClient }: YearAi, { title, artist }: SongToCheck): Promise<AiAnswer> => {
    askedInRun += 1;

    try {
      return await aiClient.findYear({ title, artist });
    } catch (cause) {
      throw new CheckStopped('ai-failed', cause);
    }
  };

  const checkSong = async (song: QueuedSong): Promise<void> => {
    const { spotifyId, year, musicBrainzYear, proposedMusicBrainz } = song;
    const originalYear = musicBrainzYear === 'saved' ? proposedMusicBrainz : await lookUp(song);
    const wasConfirmedByHost = current !== song;

    if (wasConfirmedByHost) {
      return;
    }

    const saveYear = (aiAnswer?: AiAnswer): Promise<boolean> =>
      save(writeCheckedYear(dir, spotifyId, toCheckedYear(year, { originalYear, aiAnswer })));

    if (!ai || originalYear === year || hasStopRequest) {
      await saveYear();

      return;
    }

    if (askedInRun >= ai.limit) {
      await saveYear();

      throw new CheckStopped('ai-limit-reached', `One run asks AI about at most ${ai.limit} songs`);
    }

    await saveYear(await askAi(ai, song));
  };

  const takeNext = (): QueuedSong | undefined => {
    current = queue.shift();
    hasStopRequest = false;

    return current;
  };

  const drain = async (): Promise<void> => {
    try {
      let song = takeNext();
      await save(copySongYears(dir));
      doneInRun += copiesInRun;
      copiesInRun = 0;

      while (song) {
        await checkSong(song);
        doneInRun += current === song && song !== songOfStoppedRun ? 1 : 0;
        song = takeNext();
      }
    } catch (error) {
      stopped = error instanceof CheckStopped ? error.reason : 'look-up-failed';
      queue.length = 0;
      const isWriteError = stopped === 'collections-read-only' || stopped === 'year-not-written';
      const cause = error instanceof CheckStopped ? error.cause : error;
      console.error('[music-party] Year check stopped:', isWriteError ? cause : messagesOf(cause));
    } finally {
      current = undefined;
      copiesInRun = 0;
    }
  };

  const start = (): void => {
    if (running) {
      return;
    }

    stopped = null;
    running = drain().finally(() => {
      running = undefined;

      if (queue.length) {
        start();
      }
    });
  };

  const enqueue = async (choice: SongChoice): Promise<void> => {
    dropCachedSongs();
    const list = await songList();
    const chosenIds = 'spotifyIds' in choice ? choice.spotifyIds : undefined;
    const filteredIds = findFilteredIds(list, 'collection' in choice ? choice.collection : 'all');
    const checkable = list.songs.filter(canCheck);
    const known = new Map(checkable.map((song) => [song.spotifyId, song]));
    const waiting = checkable.filter(waitsForCheck).map(({ spotifyId }) => spotifyId);
    const wanted = chosenIds ?? waiting.filter((id) => filteredIds.has(id));
    const idsInRun = findIdsInRun();
    wanted
      .filter((id) => known.has(id) && !idsInRun.has(id))
      .map((id) => known.get(id)!)
      .forEach((song) => queue.push({ ...song, musicBrainzYear: !chosenIds && isChecked(song) ? 'saved' : 'look-up' }));

    const startsAfterStop = hasStopRequest && queue.length > 0;

    if (!running || startsAfterStop) {
      const chosen = chosenIds ? new Set(chosenIds) : filteredIds;
      const queued = new Set(queue.map(({ spotifyId }) => spotifyId));
      askedInRun = 0;
      doneInRun = 0;
      songOfStoppedRun = current;
      copiesInRun = running ? 0 : list.unevenSongs.filter((id) => chosen.has(id) && !queued.has(id)).length;
    }

    if (queue.length || list.unevenSongs.some((id) => filteredIds.has(id))) {
      start();
    } else if (!running) {
      stopped = null;
    }
  };

  const host = express.Router();
  host.get('/years', async (_req, res) => void res.json(await status()));
  host.post('/years/check', async (req, res) => {
    await enqueue(parseWith(checkSchema, req.body ?? {}));
    res.json(await status());
  });
  host.post('/years/stop', async (_req, res) => {
    queue.length = 0;
    hasStopRequest = true;
    res.json(await status());
  });

  return {
    host,
    /** The Spotify ids of the songs that a check of all Collections would take now, without those of the current run. */
    findSongsToCheck,
    /** Call after the host confirmed the year: takes the song out of the queue, or drops its check in progress. */
    forget: (spotifyId: string): void => {
      const waiting = queue.findIndex((song) => song.spotifyId === spotifyId);

      if (waiting >= 0) {
        queue.splice(waiting, 1);
      }

      if (current?.spotifyId === spotifyId) {
        current = undefined;
      }

      dropCachedSongs();
    },
    whenIdle: async (): Promise<void> => running,
  };
};
