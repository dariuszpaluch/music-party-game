import express from 'express';
import { constants } from 'http2';
import { z } from 'zod';

import type { CollectionCode, SongSources } from '../../shared/collections';
import { MAX_SONG_TEXT } from '../../shared/songs';
import { CONFIRMED_YEAR_MAX, CONFIRMED_YEAR_MIN } from '../../shared/years';
import type { PickedCollections } from '../collections/collectionFilter';
import { isReadOnlyError } from '../collections/confirmedYear';
import type { CollectionFileRow } from '../collections/songYear';
import { HttpError, parseWith } from '../core';
import { editCard, removeFromDeck } from '../game/cardsInPlay';
import type { ChangeGame, GameDocument } from '../game/gameStore';
import { playOutsideGame, refuseWhileGameRuns } from '../music/musicOutsideGame';
import type { Speaker } from '../music/speaker';
import type { SongEditsStore } from './songEdits';
import { buildSongsPage, listedRow, MAX_SONGS_LIMIT, songListQuerySchema, songIdText } from './songsPage';
import type { SwitchedOffSongs } from './switchedOffSongs';

const songIdSchema = z.object({ songId: songIdText });
const switchSchema = z.object({
  songIds: z.array(songIdText).max(MAX_SONGS_LIMIT),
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
  /** The ids of the songs that a Year check of all Collections would take now. */
  findSongsToCheck: () => Promise<ReadonlySet<string>>;
  /**
   * Writes the Confirmed year into the collection files and gives the number of files that hold the song. Throws the
   * file system error of a read-only folder.
   */
  confirmYear: (songId: string, year: number) => Promise<number>;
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

  host.get('/songs', async (req, res) => {
    const query = parseWith(songListQuerySchema, req.query);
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
    const { songIds, switchedOn } = parseWith(switchSchema, req.body);

    if (switchedOn) {
      await switchedOffSongs.remove(...songIds);

      return void res.status(constants.HTTP_STATUS_NO_CONTENT).end();
    }

    await switchedOffSongs.add(...songIds);

    if ((await game.get()).phase === 'lobby') {
      return void res.status(constants.HTTP_STATUS_NO_CONTENT).end();
    }

    await changeGame((state) => removeFromDeck(state, songIds));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  const songUnknown = (): HttpError => new HttpError(constants.HTTP_STATUS_NOT_FOUND, 'song-unknown');

  const findRow = async (songId: string, collection?: CollectionCode): Promise<CollectionFileRow | undefined> =>
    (await catalog()).collections
      .filter(({ code }) => collection === undefined || code === collection)
      .flatMap(({ rows }) => rows)
      .find((row) => row.songId === songId);

  const findSong = async (songId: string, collection?: CollectionCode) => {
    const csv = await findRow(songId, collection);
    const listed = csv && listedRow(csv, await game.get());
    const year = csv?.year ?? listed?.year;

    if (!csv || year === undefined) {
      throw songUnknown();
    }

    return { text: listed ?? csv, year, isYearInFile: csv.year !== undefined };
  };

  const findSources = async (songId: string): Promise<SongSources> => {
    const row = await findRow(songId);

    if (!row) {
      throw songUnknown();
    }

    return row.sources;
  };

  const saveConfirmedYear = async (songId: string, year: number): Promise<void> => {
    const written = await confirmYear(songId, year).catch((error: unknown) => {
      throw isReadOnlyError(error) ? new HttpError(constants.HTTP_STATUS_CONFLICT, 'collections-read-only') : error;
    });

    if (!written) {
      throw new HttpError(constants.HTTP_STATUS_CONFLICT, 'year-not-written');
    }
  };

  host.put('/songs/:songId', async (req, res) => {
    const { songId } = parseWith(songIdSchema, req.params);
    const { title, artist, year, collection } = parseWith(editSchema, req.body);
    const song = await findSong(songId, collection);
    const hasTextToCompare = song.text.title !== '' && song.text.artist !== '';

    if (!hasTextToCompare) {
      throw songUnknown();
    }

    if (song.isYearInFile || year !== song.year) {
      await saveConfirmedYear(songId, year);
    }

    const edit = {
      ...(title !== song.text.title && { title }),
      ...(artist !== song.text.artist && { artist }),
    };

    if (Object.keys(edit).length) {
      await songEdits.set(songId, edit);
    }

    await changeGame((state) => editCard(state, songId, { title, artist, year }));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  host.put('/songs/:songId/year', async (req, res) => {
    const { songId } = parseWith(songIdSchema, req.params);
    const { year } = parseWith(yearSchema, req.body);
    await findSong(songId);
    await saveConfirmedYear(songId, year);
    await changeGame((state) => editCard(state, songId, { year }));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  host.post('/songs/:songId/preview', async (req, res) => {
    const { songId } = parseWith(songIdSchema, req.params);
    await playOutsideGame({ game, speaker }, () => findSources(songId));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  host.post('/songs/preview/stop', async (_req, res) => {
    await refuseWhileGameRuns(game);
    await speaker.returnToBackground();
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  return { host };
};
