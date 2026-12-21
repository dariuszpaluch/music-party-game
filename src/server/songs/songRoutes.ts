import express, { type ErrorRequestHandler } from 'express';
import { z } from 'zod';

import type { CollectionCode } from '../../shared/collections';
import { MAX_SONG_TEXT, SONG_TABS, SONGS_PAGE_SIZE, type SongRow, type SongsPage } from '../../shared/songs';
import { FIXED_YEAR_MAX, FIXED_YEAR_MIN, type YearEntry, type YearsMap } from '../../shared/years';
import { printedYears, resolveYear } from '../collections/buildDeck';
import type { LoadedCollection } from '../collections/loadCollections';
import type { CollectionFileRow } from '../collections/parseCsv';
import { HttpError, parseWith } from '../core';
import type { ChangeGame, GameDocument } from '../game/gameStore';
import { refuse } from '../game/refusal';
import type { Card, GameState } from '../game/state';
import { MusicError } from '../music/musicPlayer';
import { plain } from '../text/normalize';
import { hasConflict, saveYear } from '../years/saveYear';
import type { SongEditsStore } from './songEdits';
import type { SwitchedOffSongs } from './switchedOffSongs';

const HTTP_CONFLICT = 409;
const HTTP_NOT_FOUND = 404;
const MAX_SONGS_LIMIT = 10_000;
const spotifyIdText = z.string().regex(/^[A-Za-z0-9]{1,40}$/);
const spotifyIdSchema = z.object({ spotifyId: spotifyIdText });
const querySchema = z.object({
  q: z.string().trim().max(100).default(''),
  collection: z.string().max(100).default('picked'),
  tab: z.enum(SONG_TABS).default('all'),
  limit: z.coerce.number().int().min(1).max(MAX_SONGS_LIMIT).default(SONGS_PAGE_SIZE),
});
const switchSchema = z.object({ spotifyIds: z.array(spotifyIdText).max(MAX_SONGS_LIMIT), switchedOn: z.boolean() });
const editSchema = z.object({
  title: z.string().trim().min(1).max(MAX_SONG_TEXT),
  artist: z.string().trim().min(1).max(MAX_SONG_TEXT),
  year: z.number().int().min(FIXED_YEAR_MIN).max(FIXED_YEAR_MAX),
  confirmed: z.boolean().default(false),
});

type SongRouteOptions = {
  catalog: () => Promise<{ collections: LoadedCollection[]; picked: CollectionCode[] }>;
  years: () => Promise<YearsMap>;
  switchedOffSongs: SwitchedOffSongs;
  game: GameDocument;
  changeGame: ChangeGame;
  preview: (spotifyId: string) => Promise<void>;
  stopPreview: () => Promise<void>;
  songEdits: SongEditsStore;
  saveYearEntry: (
    spotifyId: string,
    decide: (entry: YearEntry | undefined) => YearEntry | 'conflict' | undefined,
  ) => Promise<YearEntry | 'conflict' | undefined>;
};

const shownCards = ({ players, table }: GameState): Card[] => [
  ...players.flatMap(({ timeline }) => timeline),
  ...(table?.turn.step === 'revealed' ? [table.turn.card] : []),
];

/** Undefined leaves the row out: the TV shows the list, so the song of the turn stays out until its reveal. */
export const listedRow = (
  row: CollectionFileRow,
  state: GameState,
): (CollectionFileRow & { year: number }) | undefined => {
  const { phase, table } = state;

  if (phase === 'playing' && table?.turn.step !== 'revealed' && table?.turn.card.spotifyId === row.spotifyId) {
    return undefined;
  }

  if (row.title && row.artist && row.year !== undefined) {
    return { ...row, year: row.year };
  }

  const shown = shownCards(state).find(({ spotifyId }) => spotifyId === row.spotifyId);

  return (
    shown && {
      spotifyId: row.spotifyId,
      title: row.title || shown.title,
      artist: row.artist || shown.artist,
      year: row.year ?? shown.year,
    }
  );
};

export const createSongRoutes = ({
  catalog,
  years,
  switchedOffSongs,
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
    const { q, collection, tab, limit } = parseWith(querySchema, req.query);
    const { collections, picked } = await catalog();
    const off = new Set(await switchedOffSongs.list());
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
    const bySpotifyId = new Map<string, SongRow>();
    inScope.forEach(({ code, rows }) =>
      rows.forEach((fileRow) => {
        const listed = listedRow(fileRow, state);

        if (!listed) {
          return;
        }

        const { spotifyId, title, artist, year } = listed;
        const row = bySpotifyId.get(spotifyId);

        if (row) {
          return void row.collections.push(code);
        }

        const resolved = resolveYear(printed, yearMap, spotifyId, year);
        const entry = yearMap[spotifyId];
        bySpotifyId.set(spotifyId, {
          spotifyId,
          title,
          artist,
          ...resolved,
          year: resolved.year ?? year,
          collectionYear: year,
          originalYear: entry?.originalYear,
          reason: resolved.unsure ? entry?.reason : undefined,
          conflict: resolved.unsure && hasConflict(entry),
          collections: [code],
          switchedOn: !off.has(spotifyId),
        });
      }),
    );
    const all = [...bySpotifyId.values()];
    const words = plain(q).split(/\s+/).filter(Boolean);
    const matching = all
      .filter(({ switchedOn, unsure }) => (tab === 'unsure' ? unsure : tab === 'all' || switchedOn === (tab === 'on')))
      .filter((row) => {
        const text = plain(`${row.title} ${row.artist} ${row.year}`);

        return words.every((word) => text.includes(word));
      })
      .sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
    const body: SongsPage = {
      items: matching.slice(0, limit),
      total: matching.length,
      scope: all.length,
      switchedOff: all.filter(({ switchedOn }) => !switchedOn).length,
      unsure: all.filter(({ unsure }) => unsure).length,
      picked,
      available: collections.filter(({ available }) => available).map(({ code, name }) => ({ code, name })),
    };
    res.json(body);
  });

  host.get(
    '/songs/switched-off-count',
    async (_req, res) => void res.json({ count: (await switchedOffSongs.list()).length }),
  );

  host.post('/songs/switch', async (req, res) => {
    const { spotifyIds, switchedOn } = parseWith(switchSchema, req.body);

    if (switchedOn) {
      await switchedOffSongs.remove(...spotifyIds);

      return void res.status(204).end();
    }

    await switchedOffSongs.add(...spotifyIds);

    if (!(await game.get()).table) {
      return void res.status(204).end();
    }

    await changeGame((state) =>
      state.table
        ? {
            ...state,
            table: {
              ...state.table,
              deck: state.table.deck.filter((card) => !spotifyIds.includes(card.spotifyId)),
              upcoming: state.table.upcoming.filter((id) => !spotifyIds.includes(id)),
            },
          }
        : state,
    );
    res.status(204).end();
  });

  host.put('/songs/:spotifyId', async (req, res) => {
    const { spotifyId } = parseWith(spotifyIdSchema, req.params);
    const { title, artist, year, confirmed } = parseWith(editSchema, req.body);
    const { collections } = await catalog();
    const printed = printedYears(collections);
    const csv = collections.flatMap(({ rows }) => rows).find((row) => row.spotifyId === spotifyId);
    const listed = csv && listedRow(csv, await game.get());
    const collectionYear = csv && (csv.year ?? listed?.year);

    if (!csv || collectionYear === undefined) {
      throw new HttpError(HTTP_NOT_FOUND, 'song-unknown');
    }

    const shownText = listed ?? csv;
    const saved = await saveYearEntry(spotifyId, (entry) => {
      const shown =
        resolveYear(printed, { ...(entry && { [spotifyId]: entry }) }, spotifyId, collectionYear).year ??
        collectionYear;

      return saveYear({ entry, collectionYear: csv.year, shown }, { year, confirmed });
    });

    if (saved === 'conflict') {
      throw new HttpError(HTTP_CONFLICT, 'year-conflict');
    }

    const edit = { ...(title !== shownText.title && { title }), ...(artist !== shownText.artist && { artist }) };

    if (Object.keys(edit).length) {
      await songEdits.set(spotifyId, edit);
    }

    if (!(await game.get()).table) {
      return void res.status(204).end();
    }

    const retitle = <T extends { spotifyId: string }>(card: T): T =>
      card.spotifyId === spotifyId ? { ...card, title, artist, year } : card;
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

  host.post('/songs/:spotifyId/preview', async (req, res) => {
    const { spotifyId } = parseWith(spotifyIdSchema, req.params);

    await refuseWhileGameRuns();
    await preview(spotifyId);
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
