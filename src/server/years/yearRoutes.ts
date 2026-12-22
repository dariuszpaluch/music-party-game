import express from 'express';
import { z } from 'zod';

import type { YearCheckStop, YearsStatus } from '../../shared/years';
import { copySongYears, isReadOnlyError, writeCheckedYear, type CheckedYear } from '../collections/confirmedYear';
import { loadCollections } from '../collections/loadCollections';
import type { CollectionFileRow } from '../collections/parseCsv';
import { isUnsureYear } from '../collections/songYear';
import { parseWith } from '../core';
import { applyEdits, type SongEdits } from '../songs/songEdits';
import type { MusicBrainzClient } from './musicBrainz';
import { findOriginalYear } from './originalYear';

const SONGS_TTL_MS = 60_000;

const checkSchema = z.object({
  spotifyIds: z.array(z.string().max(40)).max(5_000).optional(),
});

type SongToCheck = CollectionFileRow & { year: number };

type SongList = { songs: SongToCheck[]; unevenSongs: string[] };

const canCheck = ({ yearStatus }: SongToCheck): boolean => yearStatus !== 'confirmed';

const isChecked = ({ yearStatus }: SongToCheck): boolean => yearStatus !== undefined;

const toCheckedYear = (year: number, originalYear: number | undefined): CheckedYear => ({
  lookedUpYear: year,
  year,
  yearStatus: originalYear === year ? 'auto-confirmed' : 'to-confirm',
  proposedMusicBrainz: originalYear === year ? undefined : originalYear,
  proposedAi: undefined,
});

class YearNotSaved extends Error {}

const stopReasonOf = (error: unknown): YearCheckStop => {
  if (!(error instanceof YearNotSaved)) {
    return 'look-up-failed';
  }

  return isReadOnlyError(error.cause) ? 'collections-read-only' : 'year-not-written';
};

/** The Year check. It writes every result into the collection files and keeps none in memory. */
export const createYears = ({
  dir,
  client,
  edits,
}: {
  dir: string;
  client: MusicBrainzClient;
  edits: () => Promise<SongEdits>;
}) => {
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
        rows.forEach((row) => {
          const { spotifyId, title, artist, year } = row;
          const gameLooksItUp = !title || !artist || year === undefined;

          if (gameLooksItUp || leftOut.has(spotifyId) || byId.has(spotifyId)) {
            return;
          }

          byId.set(spotifyId, { ...row, year });
        }),
      );

    return { songs: [...byId.values()], unevenSongs: loaded.unevenSongs };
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
    const notChecked = checkable.filter((song) => !isChecked(song)).map(({ spotifyId }) => spotifyId);

    return {
      job: {
        running: running !== undefined,
        done: checked.length,
        total: checkable.length,
        left: new Set([...notChecked, ...unevenSongs]).size,
        unsure: checked.filter(isUnsureYear).length,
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

  const checkSong = async ({ spotifyId, title, artist, year }: SongToCheck): Promise<void> => {
    const recordings = await client.searchRecordings(title, artist);
    const originalYear = findOriginalYear({ title, artist }, recordings);
    await save(writeCheckedYear(dir, spotifyId, toCheckedYear(year, originalYear)));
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
    dropCachedSongs();
    const { songs, unevenSongs } = await songList();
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
    /** Call after the host confirmed the year: takes the song out of the queue. */
    forget: (spotifyId: string): void => {
      const waiting = queue.findIndex((song) => song.spotifyId === spotifyId);

      if (waiting >= 0) {
        queue.splice(waiting, 1);
      }

      dropCachedSongs();
    },
    whenIdle: async (): Promise<void> => running,
  };
};
