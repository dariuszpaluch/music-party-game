import express from 'express';
import { z } from 'zod';

import { isUnsureYear, type YearCheckResult, type YearCheckStop, type YearsStatus } from '../../shared/years';
import { copySongYears, isReadOnlyError, writeAutoConfirmedYear } from '../collections/confirmedYear';
import { loadCollections } from '../collections/loadCollections';
import type { SongYearStatus } from '../collections/songYear';
import { parseWith } from '../core';
import { applyEdits, type SongEdits } from '../songs/songEdits';
import { assessYear } from './assess';
import type { MusicBrainzClient } from './musicBrainz';

const SONGS_TTL_MS = 60_000;

const checkSchema = z.object({
  spotifyIds: z.array(z.string().max(40)).max(5_000).optional(),
});

type SongToCheck = {
  spotifyId: string;
  title: string;
  artist: string;
  collectionYear: number;
  yearStatus: SongYearStatus | undefined;
};

type SongList = { songs: SongToCheck[]; unevenSongs: string[] };

const canCheck = ({ yearStatus }: SongToCheck): boolean => yearStatus !== 'confirmed';

class YearNotSaved extends Error {}

const stopReasonOf = (error: unknown): YearCheckStop => {
  if (!(error instanceof YearNotSaved)) {
    return 'look-up-failed';
  }

  return isReadOnlyError(error.cause) ? 'collections-read-only' : 'year-not-written';
};

/**
 * The Year check. It writes `auto-confirmed` into the collection files when MusicBrainz confirms the year. The other
 * results stay in memory only: a new server start has none.
 */
export const createYears = ({
  dir,
  client,
  edits,
}: {
  dir: string;
  client: MusicBrainzClient;
  edits: () => Promise<SongEdits>;
}) => {
  const results = new Map<string, YearCheckResult>();
  const decidedDuringLookup = new Set<string>();
  const loggedSongs = new Set<string>();
  let running: Promise<void> | undefined;
  let stopped: YearCheckStop | null = null;
  const queue: SongToCheck[] = [];
  let current: SongToCheck | undefined;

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
    const loaded = await loadCollections(dir);
    const collections = applyEdits(loaded.collections, await edits());
    const leftOut = new Set(loaded.skippedConfirmed);
    logOnce(loaded.skippedConfirmed);
    const byId = new Map<string, SongToCheck>();
    collections
      .filter((collection) => collection.available)
      .forEach(({ rows }) =>
        rows.forEach(({ spotifyId, title, artist, year, yearStatus }) => {
          const gameLooksItUp = !title || !artist || year === undefined;

          if (gameLooksItUp || leftOut.has(spotifyId) || byId.has(spotifyId)) {
            return;
          }

          byId.set(spotifyId, { spotifyId, title, artist, collectionYear: year, yearStatus });
        }),
      );

    return { songs: [...byId.values()], unevenSongs: loaded.unevenSongs };
  };

  const songList = async (fresh = false): Promise<SongList> => {
    if (!fresh && cached && Date.now() - cached.at < SONGS_TTL_MS) {
      return cached.list;
    }

    const changesBeforeRead = fileChanges;
    const list = await readSongs();

    if (changesBeforeRead === fileChanges) {
      cached = { at: Date.now(), list };
    }

    return list;
  };

  const isChecked = ({ spotifyId, yearStatus }: SongToCheck): boolean =>
    yearStatus !== undefined || results.has(spotifyId);

  const status = async (): Promise<YearsStatus> => {
    const { songs, unevenSongs } = await songList();
    const checkable = songs.filter(canCheck);
    const checked = checkable.filter(isChecked);
    const notChecked = checkable.filter((song) => !isChecked(song)).map(({ spotifyId }) => spotifyId);

    return {
      job: {
        running: running !== undefined,
        done: checked.length,
        total: checkable.length,
        left: new Set([...notChecked, ...unevenSongs]).size,
        unsure: checked.filter(({ spotifyId, collectionYear }) => isUnsureYear(results.get(spotifyId), collectionYear))
          .length,
        stopped,
        current: current ? { spotifyId: current.spotifyId, title: current.title, artist: current.artist } : null,
        queued: queue.map(({ spotifyId }) => spotifyId),
      },
    };
  };

  const save = async <T>(write: Promise<T>): Promise<T> => {
    try {
      return await write;
    } catch (cause) {
      throw new YearNotSaved(cause instanceof Error ? cause.message : String(cause), { cause });
    } finally {
      dropCachedSongs();
    }
  };

  const checkSong = async ({ spotifyId, title, artist, collectionYear }: SongToCheck): Promise<void> => {
    const recordings = await client.searchRecordings(title, artist);
    const { originalYear, reason } = assessYear({ title, artist }, collectionYear, recordings);

    if (decidedDuringLookup.delete(spotifyId)) {
      return;
    }

    const isResultCurrent =
      originalYear !== collectionYear || (await save(writeAutoConfirmedYear(dir, spotifyId, collectionYear)));

    if (isResultCurrent) {
      results.set(spotifyId, { originalYear, reason });
    }
  };

  const takeNext = (): SongToCheck | undefined => {
    current = queue.shift();

    return current;
  };

  const drain = async (): Promise<void> => {
    try {
      let song = takeNext();
      await save(copySongYears(dir));

      while (song) {
        await checkSong(song);
        song = takeNext();
      }
    } catch (error) {
      stopped = stopReasonOf(error);
      queue.length = 0;
      const { cause } = error instanceof YearNotSaved ? error : { cause: undefined };
      console.error('[music-party] Year check stopped:', cause ?? (error instanceof Error ? error.message : error));
    } finally {
      current = undefined;
      decidedDuringLookup.clear();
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

  const enqueue = async (ids: string[] | undefined): Promise<void> => {
    const { songs, unevenSongs } = await songList(true);
    const checkable = songs.filter(canCheck);
    const known = new Map(checkable.map((song) => [song.spotifyId, song]));
    const wanted = ids ?? checkable.filter((song) => !isChecked(song)).map(({ spotifyId }) => spotifyId);
    wanted
      .filter((id) => known.has(id) && id !== current?.spotifyId && !queue.some(({ spotifyId }) => spotifyId === id))
      .forEach((id) => queue.push(known.get(id)!));

    if (queue.length || unevenSongs.length) {
      start();
    } else if (!running) {
      stopped = null;
    }
  };

  const host = express.Router();
  host.get('/years', async (_req, res) => void res.json(await status()));
  host.post('/years/check', async (req, res) => {
    const { spotifyIds } = parseWith(checkSchema, req.body ?? {});
    await enqueue(spotifyIds);
    res.json(await status());
  });
  host.post('/years/stop', async (_req, res) => {
    queue.length = 0;
    res.json(await status());
  });

  return {
    host,
    results: (): ReadonlyMap<string, YearCheckResult> => results,
    /** Call after the host confirmed the year: drops the result and the song from the queue. */
    forget: (spotifyId: string): void => {
      results.delete(spotifyId);
      const waiting = queue.findIndex((song) => song.spotifyId === spotifyId);

      if (waiting >= 0) {
        queue.splice(waiting, 1);
      }

      if (current?.spotifyId === spotifyId) {
        decidedDuringLookup.add(spotifyId);
      }

      dropCachedSongs();
    },
    whenIdle: async (): Promise<void> => running,
  };
};
