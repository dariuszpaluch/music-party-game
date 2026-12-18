import express, { type ErrorRequestHandler } from 'express';
import { z } from 'zod';

import type { CollectionCode } from '../../shared/collections';
import { MAX_SONG_TEXT, SONG_TABS, SONGS_PAGE_SIZE, type SongRow, type SongsPage } from '../../shared/songs';
import { FIXED_YEAR_MAX, FIXED_YEAR_MIN, type YearEntry, type YearsMap } from '../../shared/years';
import { printedYears, resolveYear } from '../collections/buildDeck';
import type { LoadedCollection } from '../collections/loadCollections';
import type { DeckRow } from '../collections/parseCsv';
import { HttpError, parseWith } from '../core';
import { refuse, type ChangeGame, type GameDocument } from '../game/gameStore';
import type { Card, GameState } from '../game/state';
import { MusicError } from '../music/musicPlayer';
import { plain } from '../text/normalize';
import { hasConflict, saveYear } from '../years/saveYear';
import type { DisabledSongs } from './disabledSongs';
import type { SongEditsStore } from './songEdits';

const HTTP_CONFLICT = 409;
const HTTP_NOT_FOUND = 404;
const trackSchema = z.object({
  trackId: z.string().regex(/^[A-Za-z0-9]{1,40}$/),
});
const querySchema = z.object({
  q: z.string().trim().max(100).default(''),
  collection: z.string().max(100).default('picked'),
  tab: z.enum(SONG_TABS).default('all'),
  page: z.coerce.number().int().min(1).default(1),
});
const switchSchema = z.object({ enabled: z.boolean() });
const editSchema = z.object({
  title: z.string().trim().min(1).max(MAX_SONG_TEXT),
  artist: z.string().trim().min(1).max(MAX_SONG_TEXT),
  year: z.number().int().min(FIXED_YEAR_MIN).max(FIXED_YEAR_MAX),
  confirmed: z.boolean().default(false),
});

type SongRouteOptions = {
  catalog: () => Promise<{ collections: LoadedCollection[]; picked: CollectionCode[] }>;
  years: () => Promise<YearsMap>;
  disabledSongs: DisabledSongs;
  game: GameDocument;
  changeGame: ChangeGame;
  preview: (trackId: string) => Promise<void>;
  stopPreview: () => Promise<void>;
  songEdits: SongEditsStore;
  saveYearEntry: (
    trackId: string,
    decide: (entry: YearEntry | undefined) => YearEntry | 'conflict' | undefined,
  ) => Promise<YearEntry | 'conflict' | undefined>;
};

const shownCards = ({ players, table }: GameState): Card[] => [
  ...players.flatMap(({ timeline }) => timeline),
  ...(table?.turn.step === 'revealed' ? [table.turn.card] : []),
];

/** Undefined leaves the row out: the TV shows the list, so the song of the turn stays out until its reveal. */
export const listedRow = (row: DeckRow, state: GameState): (DeckRow & { year: number }) | undefined => {
  const { phase, table } = state;

  if (phase === 'playing' && table?.turn.step !== 'revealed' && table?.turn.card.trackId === row.trackId) {
    return undefined;
  }

  if (row.title && row.artist && row.year !== undefined) {
    return { ...row, year: row.year };
  }

  const shown = shownCards(state).find(({ trackId }) => trackId === row.trackId);

  return (
    shown && {
      trackId: row.trackId,
      title: row.title || shown.title,
      artist: row.artist || shown.artist,
      year: row.year ?? shown.year,
    }
  );
};

export const createSongRoutes = ({
  catalog,
  years,
  disabledSongs,
  game,
  changeGame,
  preview,
  stopPreview,
  songEdits,
  saveYearEntry,
}: SongRouteOptions) => {
  const host = express.Router();

  const refuseWhileGameRuns = async (): Promise<void> => {
    if ((await game.get()).phase === 'playing') {
      refuse('already-started');
    }
  };

  host.get('/songs', async (req, res) => {
    const { q, collection, tab, page } = parseWith(querySchema, req.query);
    const { collections, picked } = await catalog();
    const off = new Set(await disabledSongs.list());
    const printed = printedYears(collections);
    const yearMap = await years();
    const state = await game.get();
    const inScope = collections.filter(({ code, available }) => {
      if (collection === 'all') {
        return available;
      }

      if (collection === 'picked') {
        return picked.includes(code);
      }

      return code === collection;
    });
    const byTrack = new Map<string, SongRow>();
    inScope.forEach(({ code, rows }) =>
      rows.forEach((deckRow) => {
        const listed = listedRow(deckRow, state);

        if (!listed) {
          return;
        }

        const { trackId, title, artist, year } = listed;
        const row = byTrack.get(trackId);

        if (row) {
          return void row.collections.push(code);
        }

        const resolved = resolveYear(printed, yearMap, trackId, year);
        const entry = yearMap[trackId];
        byTrack.set(trackId, {
          trackId,
          title,
          artist,
          ...resolved,
          year: resolved.year ?? year,
          csvYear: year,
          mbYear: entry?.mbYear,
          reason: resolved.unsure ? entry?.reason : undefined,
          conflict: resolved.unsure && hasConflict(entry),
          collections: [code],
          enabled: !off.has(trackId),
        });
      }),
    );
    const all = [...byTrack.values()];
    const words = plain(q).split(/\s+/).filter(Boolean);
    const matching = all
      .filter(({ enabled, unsure }) => (tab === 'unsure' ? unsure : tab === 'all' || enabled === (tab === 'on')))
      .filter((row) => {
        const text = plain(`${row.title} ${row.artist} ${row.year}`);

        return words.every((word) => text.includes(word));
      })
      .sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
    const body: SongsPage = {
      items: matching.slice((page - 1) * SONGS_PAGE_SIZE, page * SONGS_PAGE_SIZE),
      page,
      pageSize: SONGS_PAGE_SIZE,
      total: matching.length,
      scope: all.length,
      disabled: all.filter(({ enabled }) => !enabled).length,
      unsure: all.filter(({ unsure }) => unsure).length,
      picked,
      available: collections.filter(({ available }) => available).map(({ code, name }) => ({ code, name })),
    };
    res.json(body);
  });

  host.get('/songs/disabled-count', async (_req, res) => void res.json({ count: (await disabledSongs.list()).length }));

  host.post('/songs/:trackId', async (req, res) => {
    const { trackId } = parseWith(trackSchema, req.params);
    const { enabled } = parseWith(switchSchema, req.body);

    if (enabled) {
      await disabledSongs.remove(trackId);
    } else {
      await disabledSongs.add(trackId);

      if (!(await game.get()).table) {
        return void res.status(204).end();
      }

      await changeGame((state) =>
        state.table
          ? {
              ...state,
              table: {
                ...state.table,
                deck: state.table.deck.filter((card) => card.trackId !== trackId),
                upcoming: state.table.upcoming.filter((id) => id !== trackId),
              },
            }
          : state,
      );
    }

    res.status(204).end();
  });

  host.put('/songs/:trackId', async (req, res) => {
    const { trackId } = parseWith(trackSchema, req.params);
    const { title, artist, year, confirmed } = parseWith(editSchema, req.body);
    const { collections } = await catalog();
    const printed = printedYears(collections);
    const csv = collections.flatMap(({ rows }) => rows).find((row) => row.trackId === trackId);
    const listed = csv && listedRow(csv, await game.get());
    const csvYear = csv && (csv.year ?? listed?.year);

    if (!csv || csvYear === undefined) {
      throw new HttpError(HTTP_NOT_FOUND, 'track-unknown');
    }

    const shownText = listed ?? csv;
    const saved = await saveYearEntry(trackId, (entry) => {
      const shown = resolveYear(printed, { ...(entry && { [trackId]: entry }) }, trackId, csvYear).year ?? csvYear;

      return saveYear({ entry, csvYear: csv.year, shown }, { year, confirmed });
    });

    if (saved === 'conflict') {
      throw new HttpError(HTTP_CONFLICT, 'year-conflict');
    }

    const edit = { ...(title !== shownText.title && { title }), ...(artist !== shownText.artist && { artist }) };

    if (Object.keys(edit).length) {
      await songEdits.set(trackId, edit);
    }

    if (!(await game.get()).table) {
      return void res.status(204).end();
    }

    const retitle = <T extends { trackId: string }>(card: T): T =>
      card.trackId === trackId ? { ...card, title, artist, year } : card;
    await changeGame((state) =>
      state.table
        ? {
            ...state,
            table: {
              ...state.table,
              deck: state.table.deck.map(retitle),
              turn: { ...state.table.turn, card: retitle(state.table.turn.card) },
            },
          }
        : state,
    );
    res.status(204).end();
  });

  host.post('/songs/:trackId/preview', async (req, res) => {
    const { trackId } = parseWith(trackSchema, req.params);

    await refuseWhileGameRuns();
    await preview(trackId);
    res.status(204).end();
  });

  host.post('/songs/preview/stop', async (_req, res) => {
    await refuseWhileGameRuns();
    await stopPreview();
    res.status(204).end();
  });

  const musicErrorsAsConflict: ErrorRequestHandler = (error, _req, _res, next) =>
    next(error instanceof MusicError ? new HttpError(HTTP_CONFLICT, error.code) : error);
  host.use(musicErrorsAsConflict);

  return { host };
};
