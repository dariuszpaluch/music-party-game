import express from 'express';
import { constants } from 'http2';
import { z } from 'zod';

import type { Song, CollectionPickStatus, CollectionCode, CollectionStatus } from '../../shared/collections';
import { HttpError, KvDocument, parseWith, type Kv } from '../core';
import type { PlayHistory } from '../songs/playHistory';
import type { SongEdits } from '../songs/songEdits';
import { applyEdits } from '../songs/songEdits';
import { buildDeck } from './buildDeck';
import { favourUnplayed } from './favourUnplayed';
import { loadCollections, savedCodes, type LoadedCollection } from './loadCollections';
import type { SongFilesOption } from './parseCsv';
import { isConfirmedYear } from './songYear';

const countsOf = (
  rows: LoadedCollection['rows'],
  switchedOff: readonly string[],
): Pick<CollectionStatus, 'cards' | 'allYearsConfirmed'> => {
  const playable = rows.filter(({ songId }) => !switchedOff.includes(songId));

  return { cards: playable.length, allYearsConfirmed: playable.length > 0 && playable.every(isConfirmedYear) };
};

const pickSchema = z.object({ picked: z.array(z.string()) });
const settingsSchema = z.object({ picked: z.array(z.string()).nullable() });
type CollectionPickSettings = z.infer<typeof settingsSchema>;

export const createCollections = ({
  store,
  dir,
  hasSongFiles,
  switchedOff,
  edits,
  chances,
  afterCollectionChoice = async () => undefined,
}: SongFilesOption & {
  store: Kv;
  dir: string;
  switchedOff: () => Promise<string[]>;
  edits: () => Promise<SongEdits>;
  chances: PlayHistory['chances'];
  /** Runs after the host saved the chosen Collections, before the answer. */
  afterCollectionChoice?: () => Promise<void>;
}) => {
  const settings = new KvDocument<CollectionPickSettings>(store, 'collections', settingsSchema, () => ({
    picked: null,
  }));

  const current = async () => {
    const loaded = await loadCollections(dir, { hasSongFiles });
    loaded.collections = applyEdits(loaded.collections, await edits());
    const available = loaded.collections.filter((collection) => collection.available).map(({ code }) => code);
    const saved = (await settings.get()).picked;
    const picked =
      saved === null
        ? available.slice(0, 1)
        : savedCodes(saved, loaded.collections).filter((code) => available.includes(code));

    return { ...loaded, picked };
  };

  const status = async (): Promise<CollectionPickStatus> => {
    const { folderFound, collections, picked } = await current();
    const off = await switchedOff();
    const { cards, skipped, isSpotifyNeeded } = buildDeck(collections, picked, Math.random, off);

    return {
      folderFound,
      collections: collections.map(({ rows, skipped: left, ...collection }) => ({
        ...collection,
        ...countsOf(rows, off),
        skipped: left,
      })),
      picked,
      deckSize: cards.length,
      isSpotifyNeeded,
      skipped,
    };
  };

  const buildGameDeck = async (
    random: () => number = Math.random,
  ): Promise<{
    cards: Song[];
    skipped: number;
    isSpotifyNeeded: boolean;
    picked: CollectionCode[];
    names: string[];
  }> => {
    const { collections, picked } = await current();
    const names = collections.filter(({ code }) => picked.includes(code)).map(({ name }) => name);

    const { cards, skipped, isSpotifyNeeded } = buildDeck(collections, picked, random, await switchedOff());

    return {
      cards: favourUnplayed(cards, await chances()),
      skipped,
      isSpotifyNeeded,
      picked,
      names,
    };
  };

  const host = express.Router();
  host.get('/collections', async (_req, res) => void res.json(await status()));
  host.post('/collections', async (req, res) => {
    const { picked } = parseWith(pickSchema, req.body);
    const { collections } = await loadCollections(dir, { hasSongFiles });

    const everyPickedHasAFile = picked.every((code) =>
      collections.some((collection) => collection.code === code && collection.available),
    );

    if (!everyPickedHasAFile) {
      throw new HttpError(constants.HTTP_STATUS_BAD_REQUEST, 'collection-missing');
    }

    await settings.set({ picked: [...new Set(picked)] });
    await afterCollectionChoice();
    res.json(await status());
  });

  return { host, buildGameDeck, catalog: current };
};
