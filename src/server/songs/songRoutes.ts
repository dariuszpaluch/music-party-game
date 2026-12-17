import express, { type ErrorRequestHandler } from 'express';
import { z } from 'zod';

import type { EditionCode } from '../../shared/decks';
import { MAX_SONG_TEXT, SONG_TABS, SONGS_PAGE_SIZE, type SongRow, type SongsPage } from '../../shared/songs';
import { FIXED_YEAR_MAX, FIXED_YEAR_MIN, type YearEntry, type YearsMap } from '../../shared/years';
import { HttpError, parseWith } from '../core';
import { printedYears, resolveYear } from '../decks/buildDeck';
import type { LoadedEdition } from '../decks/loadEditions';
import type { DeckRow } from '../decks/parseCsv';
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
  /** `picked`, `all` or an edition code; an unknown code shows no songs. */
  deck: z.string().max(100).default('picked'),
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
  catalog: () => Promise<{ editions: LoadedEdition[]; picked: EditionCode[] }>;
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

/**
 * The cards a screen has shown: the timelines and the song of the turn after its reveal. Not the discard pile: a
 * skipped or removed card sits there and was never revealed.
 */
const shownCards = ({ players, table }: GameState): Card[] => [
  ...players.flatMap(({ timeline }) => timeline),
  ...(table?.turn.step === 'revealed' ? [table.turn.card] : []),
];

/**
 * How the song list shows a row, or undefined to leave it out. The TV shows the list, so the song of the turn is left
 * out until its reveal. A row the deck file gives without text or year has data only from Spotify, during a game:
 * it is listed with the game's text and year once a screen has shown it.
 */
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

/** A switch applies at once: the song leaves the deck of a running game too. */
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

  host.get('/songs', async (req, res) => {
    const { q, deck, tab, page } = parseWith(querySchema, req.query);
    const { editions, picked } = await catalog();
    const off = new Set(await disabledSongs.list());
    const printed = printedYears(editions);
    const yearMap = await years();
    const state = await game.get();
    const inScope = editions.filter(({ code, available }) => {
      if (deck === 'all') {
        return available;
      }

      if (deck === 'picked') {
        return picked.includes(code);
      }

      return code === deck;
    });
    // The first edition that holds a song names it, like in the deck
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
          return void row.editions.push(code);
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
          editions: [code],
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
      available: editions.filter(({ available }) => available).map(({ code, name }) => ({ code, name })),
    };
    res.json(body);
  });

  // For the "Lista piosenek · N wyłączone" link of the settings: all disabled songs, in any deck
  host.get('/songs/disabled-count', async (_req, res) => void res.json({ count: (await disabledSongs.list()).length }));

  host.post('/songs/:trackId', async (req, res) => {
    const { trackId } = parseWith(trackSchema, req.params);
    const { enabled } = parseWith(switchSchema, req.body);

    if (enabled) {
      await disabledSongs.remove(trackId);
    } else {
      await disabledSongs.add(trackId);

      // Out of the cards still to come. The song in play now keeps its turn ("Pomiń piosenkę" swaps it); a song switched
      // on again is not put back before the next game.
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

  // The host fixes title, artist and year. A year in conflict needs the MusicBrainz year or the "Potwierdź dane" box.
  host.put('/songs/:trackId', async (req, res) => {
    const { trackId } = parseWith(trackSchema, req.params);
    const { title, artist, year, confirmed } = parseWith(editSchema, req.body);
    const { editions } = await catalog();
    const printed = printedYears(editions);
    const csv = editions.flatMap(({ rows }) => rows).find((row) => row.trackId === trackId);
    // A track without a year in its file has the year of the game, once a screen has shown it
    const listed = csv && listedRow(csv, await game.get());
    const csvYear = csv && (csv.year ?? listed?.year);

    if (!csv || csvYear === undefined) {
      throw new HttpError(HTTP_NOT_FOUND, 'track-unknown');
    }

    const shownText = listed ?? csv;
    // The 409 check and the write happen in one update. A failed text write after it leaves a year that a retry
    // saves again with the same result.
    const saved = await saveYearEntry(trackId, (entry) => {
      const shown = resolveYear(printed, { ...(entry && { [trackId]: entry }) }, trackId, csvYear).year ?? csvYear;

      return saveYear({ entry, csvYear: csv.year, shown }, { year, confirmed });
    });

    if (saved === 'conflict') {
      throw new HttpError(HTTP_CONFLICT, 'year-conflict');
    }

    // Only what the host changed: the rest may be Spotify data (a song with only a link), which is not kept
    const edit = { ...(title !== shownText.title && { title }), ...(artist !== shownText.artist && { artist }) };

    if (Object.keys(edit).length) {
      await songEdits.set(trackId, edit);
    }

    // The cards still to come and the song in play get the new text and year too (the answer check and the hit check read the turn card)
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

    // The speaker belongs to the turn while a game runs
    if ((await game.get()).phase === 'playing') {
      refuse('already-started');
    }

    await preview(trackId);
    res.status(204).end();
  });

  host.post('/songs/preview/stop', async (_req, res) => {
    if ((await game.get()).phase === 'playing') {
      refuse('already-started');
    }

    await stopPreview();
    res.status(204).end();
  });

  /** A speaker problem is the host's to fix: 409 with the code, as in the music routes. */
  const musicErrors: ErrorRequestHandler = (error, _req, _res, next) =>
    next(error instanceof MusicError ? new HttpError(HTTP_CONFLICT, error.code) : error);
  host.use(musicErrors);

  return { host };
};
