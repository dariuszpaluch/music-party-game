import express from 'express';
import { constants } from 'http2';
import { z } from 'zod';

import type { CollectionCode } from '../../shared/collections';
import { MAX_SONG_TEXT, SONG_TABS, SONGS_PAGE_SIZE } from '../../shared/songs';
import { CONFIRMED_YEAR_MAX, CONFIRMED_YEAR_MIN } from '../../shared/years';
import { collectionFilterSchema, type PickedCollections } from '../collections/collectionFilter';
import { isReadOnlyError } from '../collections/confirmedYear';
import { HttpError, parseWith } from '../core';
import { editCard, removeFromDeck } from '../game/cardsInPlay';
import type { ChangeGame, GameDocument } from '../game/gameStore';
import { refuse } from '../game/refusal';
import type { Speaker } from '../music/speaker';
import type { SongEditsStore } from './songEdits';
import { buildSongsPage, listedRow } from './songsPage';
import type { SwitchedOffSongs } from './switchedOffSongs';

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
  collection: z.string().optional(),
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
  speaker: Pick<Speaker, 'playOverBackground' | 'returnToBackground'>;
  songEdits: SongEditsStore;
};

export const createSongRoutes = ({
  catalog,
  findSongsToCheck,
  confirmYear,
  switchedOffSongs,
  game,
  changeGame,
  speaker,
  songEdits,
}: SongRouteOptions) => {
  const host = express.Router();

  const refuseWhileGameRuns = async (): Promise<void> => {
    if ((await game.get()).phase === 'playing') {
      refuse('already-started');
    }
  };

  host.get('/songs', async (req, res) => {
    const query = parseWith(querySchema, req.query);
    const loaded = await catalog();
    const songsToCheck = await findSongsToCheck();
    const switchedOff = await switchedOffSongs.list();
    const state = await game.get();
    res.json(buildSongsPage({ catalog: loaded, songsToCheck, switchedOff, state, query }));
  });

  host.get(
    '/songs/switched-off-count',
    async (_req, res) => void res.json({ count: (await switchedOffSongs.list()).length }),
  );

  host.post('/songs/switch', async (req, res) => {
    const { spotifyIds, switchedOn } = parseWith(switchSchema, req.body);

    if (switchedOn) {
      await switchedOffSongs.remove(...spotifyIds);

      return void res.status(constants.HTTP_STATUS_NO_CONTENT).end();
    }

    await switchedOffSongs.add(...spotifyIds);

    if (!(await game.get()).table) {
      return void res.status(constants.HTTP_STATUS_NO_CONTENT).end();
    }

    await changeGame((state) => removeFromDeck(state, spotifyIds));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  const songUnknown = (): HttpError => new HttpError(constants.HTTP_STATUS_NOT_FOUND, 'song-unknown');

  const findSong = async (spotifyId: string, collection?: CollectionCode) => {
    const csv = (await catalog()).collections
      .filter(({ code }) => collection === undefined || code === collection)
      .flatMap(({ rows }) => rows)
      .find((row) => row.spotifyId === spotifyId);
    const listed = csv && listedRow(csv, await game.get());
    const year = csv?.year ?? listed?.year;

    if (!csv || year === undefined) {
      throw songUnknown();
    }

    return { text: listed ?? csv, year, isYearInFile: csv.year !== undefined };
  };

  const saveConfirmedYear = async (spotifyId: string, year: number): Promise<void> => {
    const written = await confirmYear(spotifyId, year).catch((error: unknown) => {
      throw isReadOnlyError(error) ? new HttpError(constants.HTTP_STATUS_CONFLICT, 'collections-read-only') : error;
    });

    if (!written) {
      throw new HttpError(constants.HTTP_STATUS_CONFLICT, 'year-not-written');
    }
  };

  host.put('/songs/:spotifyId', async (req, res) => {
    const { spotifyId } = parseWith(spotifyIdSchema, req.params);
    const { title, artist, year, collection } = parseWith(editSchema, req.body);
    const song = await findSong(spotifyId, collection);
    const hasTextToCompare = song.text.title !== '' && song.text.artist !== '';

    if (!hasTextToCompare) {
      throw songUnknown();
    }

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

    await changeGame((state) => editCard(state, spotifyId, { title, artist, year }));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  host.put('/songs/:spotifyId/year', async (req, res) => {
    const { spotifyId } = parseWith(spotifyIdSchema, req.params);
    const { year } = parseWith(yearSchema, req.body);
    await findSong(spotifyId);
    await saveConfirmedYear(spotifyId, year);
    await changeGame((state) => editCard(state, spotifyId, { year }));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  host.post('/songs/:spotifyId/preview', async (req, res) => {
    const { spotifyId } = parseWith(spotifyIdSchema, req.params);

    await refuseWhileGameRuns();
    await speaker.playOverBackground(`spotify:track:${spotifyId}`, refuseWhileGameRuns);
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  host.post('/songs/preview/stop', async (_req, res) => {
    await refuseWhileGameRuns();
    await speaker.returnToBackground();
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  return { host };
};
