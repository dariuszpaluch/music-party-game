import { HttpError, KvDocument, parseWith, type Kv } from '@home/core';
import express from 'express';
import { z } from 'zod';

import { PRINTED_EDITIONS } from '../../shared/decks';
import {
  FIXED_YEAR_MAX,
  FIXED_YEAR_MIN,
  UNSURE_REASONS,
  type YearEntry,
  type YearsMap,
  type YearsStatus,
} from '../../shared/years';
import { loadEditions } from '../decks/loadEditions';
import { assessYear } from './assess';
import type { MusicBrainzClient } from './musicBrainz';

const HTTP_NOT_FOUND = 404;
/** The host screen polls `GET /years`; the CSV files are read again only after this time (and at each check run). */
const TRACKS_TTL_MS = 60_000;

const entrySchema = z.object({
  csvYear: z.number().int(),
  mbYear: z.number().int().optional(),
  year: z.number().int(),
  status: z.enum(['ok', 'unsure', 'fixed']),
  reason: z.enum(UNSURE_REASONS).optional(),
});
/** Year entries by Spotify track id, saved in the kv key `years`. */
const yearsSchema: z.ZodType<YearsMap> = z.record(z.string(), entrySchema);
const fixSchema = z.object({ year: z.number().int().min(FIXED_YEAR_MIN).max(FIXED_YEAR_MAX) });
/** No ids: every track that has no result yet. With ids: those tracks, also the ones that have a result ("Ponów"). */
const checkSchema = z.object({ trackIds: z.array(z.string().max(40)).max(5_000).optional() });

type Track = { trackId: string; title: string; artist: string; csvYear: number; printed: boolean };

/**
 * The original years: the MusicBrainz check (a queue the host fills, worked off one track at a time), the hand
 * fixes, and the year map the deck builder reads. A printed-card track and a hand-fixed track are never looked up.
 * @param options - kv store, folder with the edition CSV files, MusicBrainz client.
 * @returns `host` (mount under `/api/host`), `map` (year entries for the deck builder), `save` (one entry, for the song editor) and `whenIdle` (waits for a running check; for tests).
 */
export const createYears = ({ store, dir, client }: { store: Kv; dir: string; client: MusicBrainzClient }) => {
  const years = new KvDocument<YearsMap>(store, 'years', yearsSchema, () => ({}));
  let running: Promise<void> | undefined;
  let stopped = false;
  /** Tracks waiting for their turn, in order. */
  const queue: Track[] = [];
  /** Queued ids that already have a result: they are looked up again. */
  const again = new Set<string>();
  let current: Track | undefined;

  let cached: { at: number; tracks: Track[] } | undefined;

  /** Every track of the available editions once, with the year of the first edition that holds it. */
  const tracks = async (fresh = false): Promise<Track[]> => {
    if (!fresh && cached && Date.now() - cached.at < TRACKS_TTL_MS) return cached.tracks;
    const list = await readTracks();
    cached = { at: Date.now(), tracks: list };
    return list;
  };

  const readTracks = async (): Promise<Track[]> => {
    const { editions } = await loadEditions(dir);
    const byId = new Map<string, Track>();
    editions
      .filter((edition) => edition.available)
      .forEach(({ code, rows }) =>
        rows.forEach(({ trackId, title, artist, year }) => {
          const known = byId.get(trackId);
          const printed = (PRINTED_EDITIONS as readonly string[]).includes(code);
          if (known) known.printed ||= printed;
          // A printed year beats a Spotify year even when a Spotify edition comes first
          else byId.set(trackId, { trackId, title, artist, csvYear: year, printed });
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
        if (entry?.status === 'fixed' || (entry && !redo)) continue;
        const verdict = assessYear({ title, artist }, csvYear, await client.searchRecordings(title, artist));
        // A hand fix made during the request stays
        await years.update((map) =>
          map[trackId]?.status === 'fixed' ? map : { ...map, [trackId]: { csvYear, ...verdict } },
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
    if (running) return;
    stopped = false;
    running = drain().finally(() => {
      running = undefined;
      if (queue.length) start();
    });
  };

  /**
   * Adds tracks to the queue and starts the worker when it is idle.
   * @param ids - Track ids to look up; without them every track that has no result yet.
   */
  const enqueue = async (ids: string[] | undefined): Promise<void> => {
    const [all, map] = await Promise.all([tracks(true), years.get()]);
    const known = new Map(all.map((track) => [track.trackId, track]));
    if (ids?.some((id) => !known.has(id))) throw new HttpError(HTTP_NOT_FOUND, 'track-unknown');
    const wanted = ids ?? all.filter(({ trackId }) => !map[trackId]).map(({ trackId }) => trackId);
    wanted
      .filter((id) => !known.get(id)?.printed && map[id]?.status !== 'fixed')
      .filter((id) => id !== current?.trackId && !queue.some(({ trackId }) => trackId === id))
      .forEach((id) => {
        queue.push(known.get(id)!);
        if (map[id]) again.add(id);
      });
    if (queue.length) start();
  };

  const host = express.Router();
  host.get('/years', async (_req, res) => void res.json(await status()));
  host.post('/years/check', express.json(), async (req, res) => {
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
  host.post('/years/:trackId', express.json(), async (req, res) => {
    const { year } = parseWith(fixSchema, req.body);
    const track = (await tracks()).find(({ trackId }) => trackId === req.params.trackId);
    if (!track) throw new HttpError(HTTP_NOT_FOUND, 'track-unknown');
    await years.update((current) => ({
      ...current,
      [track.trackId]: { csvYear: track.csvYear, mbYear: current[track.trackId]?.mbYear, year, status: 'fixed' },
    }));
    res.json(await status());
  });
  /** Saves the entry of one song (the song editor). */
  const save = async (trackId: string, entry: YearEntry): Promise<void> => {
    await years.update((map) => ({ ...map, [trackId]: entry }));
  };
  return { host, map: (): Promise<YearsMap> => years.get(), save, whenIdle: async (): Promise<void> => running };
};
