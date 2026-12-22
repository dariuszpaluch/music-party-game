import express, { type ErrorRequestHandler } from 'express';
import { z } from 'zod';

import {
  MAX_SONG_TEXT,
  SONG_TABS,
  SONGS_PAGE_SIZE,
  type SongRow,
  type SongSource,
  type SongsPage,
} from '../../shared/songs';
import { CONFIRMED_YEAR_MAX, CONFIRMED_YEAR_MIN } from '../../shared/years';
import {
  collectionFilterSchema,
  findFilteredCollections,
  type PickedCollections,
} from '../collections/collectionFilter';
import { isReadOnlyError } from '../collections/confirmedYear';
import type { CollectionFileRow } from '../collections/parseCsv';
import { isUnsureYear } from '../collections/songYear';
import { HttpError, parseWith } from '../core';
import type { ChangeGame, GameDocument } from '../game/gameStore';
import { refuse } from '../game/refusal';
import type { Card, GameState } from '../game/state';
import { MusicError } from '../music/musicPlayer';
import { plain } from '../text/normalize';
import type { SongEditsStore } from './songEdits';
import type { SwitchedOffSongs } from './switchedOffSongs';

const HTTP_CONFLICT = 409;
const HTTP_NOT_FOUND = 404;
const MAX_SONGS_LIMIT = 10_000;
const spotifyIdText = z.string().regex(/^[A-Za-z0-9]{1,40}$/);
const spotifyIdSchema = z.object({ spotifyId: spotifyIdText });
const querySchema = z.object({
  q: z.string().trim().max(100).default(''),
  collection: collectionFilterSchema.default('picked'),
  tab: z.enum(SONG_TABS).default('all'),
  edited: spotifyIdText.optional(),
  limit: z.coerce.number().int().min(1).max(MAX_SONGS_LIMIT).default(SONGS_PAGE_SIZE),
});
const switchSchema = z.object({
  spotifyIds: z.array(spotifyIdText).max(MAX_SONGS_LIMIT),
  switchedOn: z.boolean(),
});
const yearSchema = z.object({
  year: z.number().int().min(CONFIRMED_YEAR_MIN).max(CONFIRMED_YEAR_MAX),
});
const editSchema = yearSchema.extend({
  title: z.string().trim().min(1).max(MAX_SONG_TEXT),
  artist: z.string().trim().min(1).max(MAX_SONG_TEXT),
});

type SongRouteOptions = {
  catalog: () => Promise<PickedCollections>;
  /** The Spotify ids of the songs that a Year check of all Collections would take now. */
  findSongsToCheck: () => Promise<ReadonlySet<string>>;
  /**
   * Writes the Confirmed year into the collection files and gives the number of files that hold the song. Throws the
   * file system error of a read-only folder.
   */
  confirmYear: (spotifyId: string, year: number) => Promise<number>;
  switchedOffSongs: SwitchedOffSongs;
  game: GameDocument;
  changeGame: ChangeGame;
  preview: (spotifyId: string) => Promise<void>;
  stopPreview: () => Promise<void>;
  songEdits: SongEditsStore;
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
      ...row,
      title: row.title || shown.title,
      artist: row.artist || shown.artist,
      year: row.year ?? shown.year,
    }
  );
};

const sourceOf = (row: CollectionFileRow): SongSource => {
  if (row.yearStatus === 'confirmed' || row.yearStatus === 'auto-confirmed') {
    return row.yearStatus;
  }

  return row.year === undefined ? 'spotify' : 'csv';
};

export const createSongRoutes = ({
  catalog,
  findSongsToCheck,
  confirmYear,
  switchedOffSongs,
  game,
  changeGame,
  preview,
  stopPreview,
  songEdits,
}: SongRouteOptions) => {
  const host = express.Router();

  const refuseWhileGameRuns = async (): Promise<void> => {
    if ((await game.get()).phase === 'playing') {
      refuse('already-started');
    }
  };

  host.get('/songs', async (req, res) => {
    const { q, collection, tab, edited, limit } = parseWith(querySchema, req.query);
    const loaded = await catalog();
    const { collections, picked } = loaded;
    const songsToCheck = await findSongsToCheck();
    const off = new Set(await switchedOffSongs.list());
    const state = await game.get();
    const inScope = findFilteredCollections(loaded, collection);
    const idsInScope = new Set(inScope.flatMap(({ rows }) => rows.map(({ spotifyId }) => spotifyId)));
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

        const source = sourceOf(fileRow);
        bySpotifyId.set(spotifyId, {
          spotifyId,
          title,
          artist,
          year,
          source,
          unsure: isUnsureYear(fileRow),
          isChecked: source === 'auto-confirmed' || isUnsureYear(fileRow),
          proposedMusicBrainz: fileRow.proposedMusicBrainz,
          proposedAi: fileRow.proposedAi,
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
      edited: edited === undefined ? undefined : bySpotifyId.get(edited),
      total: matching.length,
      scope: all.length,
      switchedOff: all.filter(({ switchedOn }) => !switchedOn).length,
      unsure: all.filter(({ unsure }) => unsure).length,
      toCheck: [...idsInScope].filter((spotifyId) => songsToCheck.has(spotifyId)).length,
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

  const findSong = async (spotifyId: string) => {
    const { collections } = await catalog();
    const csv = collections.flatMap(({ rows }) => rows).find((row) => row.spotifyId === spotifyId);
    const listed = csv && listedRow(csv, await game.get());
    const year = csv?.year ?? listed?.year;

    if (!csv || year === undefined) {
      throw new HttpError(HTTP_NOT_FOUND, 'song-unknown');
    }

    return { text: listed ?? csv, year, isYearInFile: csv.year !== undefined };
  };

  const saveConfirmedYear = async (spotifyId: string, year: number): Promise<void> => {
    const written = await confirmYear(spotifyId, year).catch((error: unknown) => {
      throw isReadOnlyError(error) ? new HttpError(HTTP_CONFLICT, 'collections-read-only') : error;
    });

    if (!written) {
      throw new HttpError(HTTP_CONFLICT, 'year-not-written');
    }
  };

  const changeCards = async (spotifyId: string, change: Partial<Card>): Promise<void> => {
    if (!(await game.get()).table) {
      return;
    }

    const changed = <T extends { spotifyId: string }>(card: T): T =>
      card.spotifyId === spotifyId ? { ...card, ...change } : card;
    await changeGame((state) =>
      state.table
        ? {
            ...state,
            table: {
              ...state.table,
              deck: state.table.deck.map(changed),
              turn: {
                ...state.table.turn,
                card: changed(state.table.turn.card),
              },
            },
          }
        : state,
    );
  };

  host.put('/songs/:spotifyId', async (req, res) => {
    const { spotifyId } = parseWith(spotifyIdSchema, req.params);
    const { title, artist, year } = parseWith(editSchema, req.body);
    const song = await findSong(spotifyId);

    if (song.isYearInFile || year !== song.year) {
      await saveConfirmedYear(spotifyId, year);
    }

    const edit = {
      ...(title !== song.text.title && { title }),
      ...(artist !== song.text.artist && { artist }),
    };

    if (Object.keys(edit).length) {
      await songEdits.set(spotifyId, edit);
    }

    await changeCards(spotifyId, { title, artist, year });
    res.status(204).end();
  });

  host.put('/songs/:spotifyId/year', async (req, res) => {
    const { spotifyId } = parseWith(spotifyIdSchema, req.params);
    const { year } = parseWith(yearSchema, req.body);
    await findSong(spotifyId);
    await saveConfirmedYear(spotifyId, year);
    await changeCards(spotifyId, { year });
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
