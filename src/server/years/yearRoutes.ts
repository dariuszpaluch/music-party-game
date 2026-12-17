import express from 'express';
import { z } from 'zod';

import { UNSURE_REASONS, type YearEntry, type YearsMap, type YearsStatus } from '../../shared/years';
import { HttpError, KvDocument, parseWith, type Kv } from '../core';
import { loadEditions } from '../decks/loadEditions';
import { applyEdits, type SongEdits } from '../songs/songEdits';
import { assessYear } from './assess';
import type { MusicBrainzClient } from './musicBrainz';

const HTTP_NOT_FOUND = 404;
/** The host screen polls `GET /years`; the CSV files are read again only after this time (and at each check run). */
const TRACKS_TTL_MS = 60_000;

const entrySchema = z.object({
  csvYear: z.number().int().optional(),
  mbYear: z.number().int().optional(),
  year: z.number().int(),
  status: z.enum(['ok', 'unsure', 'fixed']),
  reason: z.enum(UNSURE_REASONS).optional(),
});
const yearsSchema: z.ZodType<YearsMap> = z.record(z.string(), entrySchema);
/** No ids: every track that has no result yet. With ids: those tracks, also the ones that have a result ("Ponów"). */
const checkSchema = z.object({ trackIds: z.array(z.string().max(40)).max(5_000).optional() });

type Track = { trackId: string; title: string; artist: string; csvYear: number; printed: boolean };

/**
 * Drops the unsure years of tracks the deck file has no year for: their `year` is the album year a game got from
 * Spotify, which must not stay after the game. A clear MusicBrainz year and a hand fix stay.
 */
export const forgetSpotifyYears = (map: YearsMap): YearsMap =>
  Object.fromEntries(
    Object.entries(map).filter(([, entry]) => entry.csvYear !== undefined || entry.status !== 'unsure'),
  );

/**
 * The original years: the MusicBrainz check (a queue the host fills, worked off one track at a time), the hand
 * fixes, and the year map the deck builder reads. A printed-card track and a hand-fixed track are never looked up.
 */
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
  const queue: Track[] = [];
  /** Queued ids that already have a result: they are looked up again. */
  const again = new Set<string>();
  let current: Track | undefined;

  let cached: { at: number; tracks: Track[] } | undefined;

  const tracks = async (fresh = false): Promise<Track[]> => {
    if (!fresh && cached && Date.now() - cached.at < TRACKS_TTL_MS) {
      return cached.tracks;
    }

    const list = await readTracks();
    cached = { at: Date.now(), tracks: list };

    return list;
  };

  const readTracks = async (): Promise<Track[]> => {
    const loaded = await loadEditions(dir);
    const editions = applyEdits(loaded.editions, await edits());
    const byId = new Map<string, Track>();
    editions
      .filter((edition) => edition.available)
      .forEach(({ rows, printed }) =>
        rows.forEach(({ trackId, title, artist, year }) => {
          // No text or year in the file: the game gets them from Spotify and looks the year up then (`deckLoader.ts`)
          if (!title || !artist || year === undefined) {
            return;
          }

          const known = byId.get(trackId);

          if (known) {
            known.printed ||= printed;
          }
          // A printed year beats a Spotify year even when a Spotify edition comes first
          else {
            byId.set(trackId, { trackId, title, artist, csvYear: year, printed });
          }
        }),
      );

    return [...byId.values()];
  };

  const status = async (): Promise<YearsStatus> => {
    const [all, map] = await Promise.all([tracks(), years.get()]);
    const lookups = all.filter(({ printed }) => !printed);

    return {
      job: {
        running: running !== undefined,
        done: lookups.filter(({ trackId }) => map[trackId]).length,
        total: lookups.length,
        unsure: lookups.filter(({ trackId }) => map[trackId]?.status === 'unsure').length,
        stopped,
        current: current ? { trackId: current.trackId, title: current.title, artist: current.artist } : null,
        queued: queue.map(({ trackId }) => trackId),
      },
    };
  };

  /** Looks up the queued tracks one by one and saves after each. Ends on the first error; the rest of the queue is dropped. */
  const drain = async (): Promise<void> => {
    try {
      for (let track = queue.shift(); track; track = queue.shift()) {
        // Set before any await, so the answer of the request that queued it already shows it in progress
        current = track;
        const { trackId, title, artist, csvYear } = track;
        const redo = again.delete(trackId);
        const entry = (await years.get())[trackId];

        // Fixed by hand while it waited, or looked up meanwhile: no request
        if (entry?.status === 'fixed' || (entry && !redo)) {
          continue;
        }

        const verdict = assessYear({ title, artist }, csvYear, await client.searchRecordings(title, artist));
        // Any change made during the request (a hand fix, a MusicBrainz year the host picked in the editor) stays
        await years.update((map) =>
          JSON.stringify(map[trackId]) === JSON.stringify(entry) ? { ...map, [trackId]: { csvYear, ...verdict } } : map,
        );
      }
    } catch (error) {
      stopped = true;
      queue.length = 0;
      again.clear();
      console.error('[music-party] MusicBrainz check stopped:', error instanceof Error ? error.message : error);
    } finally {
      current = undefined;
    }
  };

  /** Starts the worker when it is idle. A track queued while the worker was ending starts it again. */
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
    const [all, map] = await Promise.all([tracks(true), years.get()]);
    const known = new Map(all.map((track) => [track.trackId, track]));

    if (ids?.some((id) => !known.has(id))) {
      throw new HttpError(HTTP_NOT_FOUND, 'track-unknown');
    }

    const wanted = ids ?? all.filter(({ trackId }) => !map[trackId]).map(({ trackId }) => trackId);
    wanted
      .filter((id) => !known.get(id)?.printed && map[id]?.status !== 'fixed')
      .filter((id) => id !== current?.trackId && !queue.some(({ trackId }) => trackId === id))
      .forEach((id) => {
        queue.push(known.get(id)!);

        if (map[id]) {
          again.add(id);
        }
      });

    if (queue.length) {
      start();
    }
  };

  const host = express.Router();
  host.get('/years', async (_req, res) => void res.json(await status()));
  host.post('/years/check', async (req, res) => {
    const { trackIds } = parseWith(checkSchema, req.body ?? {});
    await enqueue(trackIds);
    res.json(await status());
  });
  // The look-up in progress ends and is saved; the tracks behind it are dropped
  host.post('/years/stop', async (_req, res) => {
    queue.length = 0;
    again.clear();
    res.json(await status());
  });

  /**
   * Decides and saves the year entry of one song (the song editor), in one write, so the decision reads the entry
   * that is replaced. The song also leaves the check queue: a look-up must not replace the host's choice.
   */
  const save = async (
    trackId: string,
    decide: (entry: YearEntry | undefined) => YearEntry | 'conflict' | undefined,
  ): Promise<YearEntry | 'conflict' | undefined> => {
    let result: YearEntry | 'conflict' | undefined;
    await years.update((map) => {
      result = decide(map[trackId]);

      return result && result !== 'conflict' ? { ...map, [trackId]: result } : map;
    });

    if (result === 'conflict') {
      return result;
    }

    const waiting = queue.findIndex((track) => track.trackId === trackId);

    if (waiting >= 0) {
      queue.splice(waiting, 1);
    }

    again.delete(trackId);
    cached = undefined;

    return result;
  };

  return {
    host,
    map: (): Promise<YearsMap> => years.get(),
    save,
    forget: async (): Promise<void> => void (await years.update(forgetSpotifyYears)),
    whenIdle: async (): Promise<void> => running,
  };
};
