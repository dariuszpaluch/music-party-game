import express from 'express';
import { z } from 'zod';

import { isUnsureYear, type YearCheckResult, type YearsStatus } from '../../shared/years';
import { loadCollections } from '../collections/loadCollections';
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
  printed: boolean;
  isYearFixed: boolean;
};

const canCheck = ({ printed, isYearFixed }: SongToCheck): boolean => !printed && !isYearFixed;

/** The Year check. Its results stay in memory only: a new server start has none. */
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
  let running: Promise<void> | undefined;
  let stopped = false;
  const queue: SongToCheck[] = [];
  let current: SongToCheck | undefined;

  let cached: { at: number; songs: SongToCheck[] } | undefined;

  const readSongs = async (): Promise<SongToCheck[]> => {
    const loaded = await loadCollections(dir);
    const collections = applyEdits(loaded.collections, await edits());
    const byId = new Map<string, SongToCheck>();
    collections
      .filter((collection) => collection.available)
      .forEach(({ rows, printed }) =>
        rows.forEach(({ spotifyId, title, artist, year, isYearFixed }) => {
          const gameLooksItUp = !title || !artist || year === undefined;

          if (gameLooksItUp) {
            return;
          }

          const known = byId.get(spotifyId);

          if (known) {
            known.printed ||= printed;
            known.isYearFixed ||= isYearFixed;
          } else {
            byId.set(spotifyId, {
              spotifyId,
              title,
              artist,
              collectionYear: year,
              printed,
              isYearFixed,
            });
          }
        }),
      );

    return [...byId.values()];
  };

  const songs = async (fresh = false): Promise<SongToCheck[]> => {
    if (!fresh && cached && Date.now() - cached.at < SONGS_TTL_MS) {
      return cached.songs;
    }

    const list = await readSongs();
    cached = { at: Date.now(), songs: list };

    return list;
  };

  const status = async (): Promise<YearsStatus> => {
    const checkable = (await songs()).filter(canCheck);
    const checked = checkable.filter(({ spotifyId }) => results.has(spotifyId));

    return {
      job: {
        running: running !== undefined,
        done: checked.length,
        total: checkable.length,
        unsure: checked.filter(({ spotifyId, collectionYear }) => isUnsureYear(results.get(spotifyId), collectionYear))
          .length,
        stopped,
        current: current ? { spotifyId: current.spotifyId, title: current.title, artist: current.artist } : null,
        queued: queue.map(({ spotifyId }) => spotifyId),
      },
    };
  };

  const drain = async (): Promise<void> => {
    try {
      for (let song = queue.shift(); song; song = queue.shift()) {
        current = song;
        const { spotifyId, title, artist, collectionYear } = song;
        const { originalYear, reason } = assessYear(
          { title, artist },
          collectionYear,
          await client.searchRecordings(title, artist),
        );

        if (!decidedDuringLookup.delete(spotifyId)) {
          results.set(spotifyId, { originalYear, reason });
        }
      }
    } catch (error) {
      stopped = true;
      queue.length = 0;
      console.error('[music-party] MusicBrainz check stopped:', error instanceof Error ? error.message : error);
    } finally {
      current = undefined;
      decidedDuringLookup.clear();
    }
  };

  const start = (): void => {
    if (running) {
      return;
    }

    stopped = false;
    running = drain().finally(() => {
      running = undefined;

      if (queue.length) {
        start();
      }
    });
  };

  const enqueue = async (ids: string[] | undefined): Promise<void> => {
    const checkable = (await songs(true)).filter(canCheck);
    const known = new Map(checkable.map((song) => [song.spotifyId, song]));
    const wanted =
      ids ?? checkable.filter(({ spotifyId }) => !results.has(spotifyId)).map(({ spotifyId }) => spotifyId);
    wanted
      .filter((id) => known.has(id) && id !== current?.spotifyId && !queue.some(({ spotifyId }) => spotifyId === id))
      .forEach((id) => queue.push(known.get(id)!));

    if (queue.length) {
      start();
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
    /** Call after the host fixed the year: drops the result and the song from the queue. */
    forget: (spotifyId: string): void => {
      results.delete(spotifyId);
      const waiting = queue.findIndex((song) => song.spotifyId === spotifyId);

      if (waiting >= 0) {
        queue.splice(waiting, 1);
      }

      if (current?.spotifyId === spotifyId) {
        decidedDuringLookup.add(spotifyId);
      }

      cached = undefined;
    },
    whenIdle: async (): Promise<void> => running,
  };
};
