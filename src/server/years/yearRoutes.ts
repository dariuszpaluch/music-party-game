import express from 'express';
import { z } from 'zod';

import { UNSURE_REASONS, type YearEntry, type YearsMap, type YearsStatus } from '../../shared/years';
import { loadCollections } from '../collections/loadCollections';
import { HttpError, KvDocument, parseWith, type Kv } from '../core';
import { applyEdits, type SongEdits } from '../songs/songEdits';
import { assessYear } from './assess';
import type { MusicBrainzClient } from './musicBrainz';

const HTTP_NOT_FOUND = 404;
const SONGS_TTL_MS = 60_000;

const entrySchema = z.object({
  collectionYear: z.number().int().optional(),
  originalYear: z.number().int().optional(),
  year: z.number().int(),
  status: z.enum(['ok', 'unsure', 'fixed']),
  reason: z.enum(UNSURE_REASONS).optional(),
});
const yearsSchema: z.ZodType<YearsMap> = z.record(z.string(), entrySchema);
const checkSchema = z.object({ spotifyIds: z.array(z.string().max(40)).max(5_000).optional() });

type SongToCheck = { spotifyId: string; title: string; artist: string; collectionYear: number; printed: boolean };

/** Drops the unsure years of songs the collection file has no year for: their `year` is Spotify's, which must not stay after the game. */
export const forgetSpotifyYears = (map: YearsMap): YearsMap =>
  Object.fromEntries(
    Object.entries(map).filter(([, entry]) => entry.collectionYear !== undefined || entry.status !== 'unsure'),
  );

export const createYears = ({
  store,
  dir,
  client,
  edits,
}: {
  store: Kv;
  dir: string;
  client: MusicBrainzClient;
  edits: () => Promise<SongEdits>;
}) => {
  const years = new KvDocument<YearsMap>(store, 'years', yearsSchema, () => ({}));
  let running: Promise<void> | undefined;
  let stopped = false;
  const queue: SongToCheck[] = [];
  const redoIds = new Set<string>();
  let current: SongToCheck | undefined;

  let cached: { at: number; songs: SongToCheck[] } | undefined;

  const songs = async (fresh = false): Promise<SongToCheck[]> => {
    if (!fresh && cached && Date.now() - cached.at < SONGS_TTL_MS) {
      return cached.songs;
    }

    const list = await readSongs();
    cached = { at: Date.now(), songs: list };

    return list;
  };

  const readSongs = async (): Promise<SongToCheck[]> => {
    const loaded = await loadCollections(dir);
    const collections = applyEdits(loaded.collections, await edits());
    const byId = new Map<string, SongToCheck>();
    collections
      .filter((collection) => collection.available)
      .forEach(({ rows, printed }) =>
        rows.forEach(({ spotifyId, title, artist, year }) => {
          const gameLooksItUp = !title || !artist || year === undefined;

          if (gameLooksItUp) {
            return;
          }

          const known = byId.get(spotifyId);

          if (known) {
            known.printed ||= printed;
          } else {
            byId.set(spotifyId, { spotifyId, title, artist, collectionYear: year, printed });
          }
        }),
      );

    return [...byId.values()];
  };

  const status = async (): Promise<YearsStatus> => {
    const [all, map] = await Promise.all([songs(), years.get()]);
    const lookups = all.filter(({ printed }) => !printed);

    return {
      job: {
        running: running !== undefined,
        done: lookups.filter(({ spotifyId }) => map[spotifyId]).length,
        total: lookups.length,
        unsure: lookups.filter(({ spotifyId }) => map[spotifyId]?.status === 'unsure').length,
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
        const redo = redoIds.delete(spotifyId);
        const entry = (await years.get())[spotifyId];

        const fixedOrLookedUpWhileItWaited = entry?.status === 'fixed' || (entry && !redo);

        if (fixedOrLookedUpWhileItWaited) {
          continue;
        }

        const verdict = assessYear({ title, artist }, collectionYear, await client.searchRecordings(title, artist));
        await years.update((map) =>
          JSON.stringify(map[spotifyId]) === JSON.stringify(entry)
            ? { ...map, [spotifyId]: { collectionYear, ...verdict } }
            : map,
        );
      }
    } catch (error) {
      stopped = true;
      queue.length = 0;
      redoIds.clear();
      console.error('[music-party] MusicBrainz check stopped:', error instanceof Error ? error.message : error);
    } finally {
      current = undefined;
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
    const [all, map] = await Promise.all([songs(true), years.get()]);
    const known = new Map(all.map((song) => [song.spotifyId, song]));

    if (ids?.some((id) => !known.has(id))) {
      throw new HttpError(HTTP_NOT_FOUND, 'song-unknown');
    }

    const wanted = ids ?? all.filter(({ spotifyId }) => !map[spotifyId]).map(({ spotifyId }) => spotifyId);
    wanted
      .filter((id) => !known.get(id)?.printed && map[id]?.status !== 'fixed')
      .filter((id) => id !== current?.spotifyId && !queue.some(({ spotifyId }) => spotifyId === id))
      .forEach((id) => {
        queue.push(known.get(id)!);

        if (map[id]) {
          redoIds.add(id);
        }
      });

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
    redoIds.clear();
    res.json(await status());
  });

  const decideAndSave = async (
    spotifyId: string,
    decide: (entry: YearEntry | undefined) => YearEntry | 'conflict' | undefined,
  ): Promise<YearEntry | 'conflict' | undefined> => {
    let result: YearEntry | 'conflict' | undefined;
    await years.update((map) => {
      result = decide(map[spotifyId]);

      return result && result !== 'conflict' ? { ...map, [spotifyId]: result } : map;
    });

    if (result === 'conflict') {
      return result;
    }

    const waiting = queue.findIndex((song) => song.spotifyId === spotifyId);

    if (waiting >= 0) {
      queue.splice(waiting, 1);
    }

    redoIds.delete(spotifyId);
    cached = undefined;

    return result;
  };

  return {
    host,
    map: (): Promise<YearsMap> => years.get(),
    save: decideAndSave,
    forget: async (): Promise<void> => void (await years.update(forgetSpotifyYears)),
    whenIdle: async (): Promise<void> => running,
  };
};
