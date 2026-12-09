import { HttpError, KvDocument, parseWith, type Kv } from '@home/core';
import express from 'express';
import { z } from 'zod';

import { PRINTED_EDITIONS } from '../../shared/decks';
import {
  FIXED_YEAR_MAX,
  FIXED_YEAR_MIN,
  UNSURE_REASONS,
  type UnsureItem,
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

type Track = { trackId: string; title: string; artist: string; csvYear: number; printed: boolean };

/**
 * The original years: the MusicBrainz check (a background job the host starts), the hand fixes, and the year map
 * the deck builder reads.
 * @param options - kv store, folder with the edition CSV files, MusicBrainz client.
 * @returns `host` (mount under `/api/host`), `map` (year entries for the deck builder) and `whenIdle` (waits for a running check; for tests).
 */
export const createYears = ({ store, dir, client }: { store: Kv; dir: string; client: MusicBrainzClient }) => {
  const years = new KvDocument<YearsMap>(store, 'years', yearsSchema, () => ({}));
  let running: Promise<void> | undefined;
  let stopped = false;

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
    const unsure = all.flatMap(({ trackId, title, artist, csvYear }): UnsureItem[] => {
      const entry = map[trackId];
      return entry?.status === 'unsure' && entry.reason
        ? [{ trackId, title, artist, csvYear, mbYear: entry.mbYear, reason: entry.reason }]
        : [];
    });
    return {
      job: {
        running: running !== undefined,
        done: lookups.filter(({ trackId }) => map[trackId]).length,
        total: lookups.length,
        unsure: unsure.length,
        stopped,
      },
      unsure,
    };
  };

  /** Looks up the tracks that have no entry yet, one by one, and saves after each. Ends on the first error. */
  const check = async (): Promise<void> => {
    try {
      const map = await years.get();
      const todo = (await tracks(true)).filter(({ printed, trackId }) => !printed && !map[trackId]);
      for (const { trackId, title, artist, csvYear } of todo) {
        const verdict = assessYear({ title, artist }, csvYear, await client.searchRecordings(title, artist));
        // A hand fix made meanwhile stays
        await years.update((current) =>
          current[trackId] ? current : { ...current, [trackId]: { csvYear, ...verdict } },
        );
      }
    } catch (error) {
      stopped = true;
      console.error('[music-party] MusicBrainz check stopped:', error instanceof Error ? error.message : error);
    }
  };

  const host = express.Router();
  host.get('/years', async (_req, res) => void res.json(await status()));
  host.post('/years/check', async (_req, res) => {
    if (!running) {
      stopped = false;
      running = check().finally(() => {
        running = undefined;
      });
    }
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
  return { host, map: (): Promise<YearsMap> => years.get(), whenIdle: async (): Promise<void> => running };
};
