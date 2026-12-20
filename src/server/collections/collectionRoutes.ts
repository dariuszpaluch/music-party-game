import express from 'express';
import { z } from 'zod';

import type { Song, CollectionPickStatus, CollectionCode } from '../../shared/collections';
import type { YearsMap } from '../../shared/years';
import { HttpError, KvDocument, parseWith, type Kv } from '../core';
import type { SongEdits } from '../songs/songEdits';
import { applyEdits } from '../songs/songEdits';
import { buildDeck } from './buildDeck';
import { loadCollections, savedCodes, type LoadedCollection } from './loadCollections';

const HTTP_BAD_REQUEST = 400;

const playableCount = (rows: LoadedCollection['rows'], switchedOff: readonly string[]): number =>
  rows.filter(({ spotifyId }) => !switchedOff.includes(spotifyId)).length;

const pickSchema = z.object({ picked: z.array(z.string()) });
const settingsSchema = z.object({ picked: z.array(z.string()).nullable() });
type CollectionPickSettings = z.infer<typeof settingsSchema>;

export const createCollections = ({
  store,
  dir,
  years,
  switchedOff,
  edits,
  afterCollectionChoice = async () => undefined,
}: {
  store: Kv;
  dir: string;
  years: () => Promise<YearsMap>;
  switchedOff: () => Promise<string[]>;
  edits: () => Promise<SongEdits>;
  /** Runs after the host saved the chosen Collections, before the answer. */
  afterCollectionChoice?: () => Promise<void>;
}) => {
  const settings = new KvDocument<CollectionPickSettings>(store, 'collections', settingsSchema, () => ({
    picked: null,
  }));

  const current = async () => {
    const loaded = await loadCollections(dir);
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
    const { cards, skipped } = buildDeck(collections, picked, Math.random, await years(), off);

    return {
      folderFound,
      collections: collections.map(({ rows, skipped: left, ...collection }) => ({
        ...collection,
        cards: playableCount(rows, off),
        skipped: left,
      })),
      picked,
      deckSize: cards.length,
      skipped,
    };
  };

  const buildGameDeck = async (
    random: () => number = Math.random,
  ): Promise<{ cards: Song[]; skipped: number; picked: CollectionCode[]; names: string[] }> => {
    const { collections, picked } = await current();
    const names = collections.filter(({ code }) => picked.includes(code)).map(({ name }) => name);

    return { ...buildDeck(collections, picked, random, await years(), await switchedOff()), picked, names };
  };

  const host = express.Router();
  host.get('/collections', async (_req, res) => void res.json(await status()));
  host.post('/collections', async (req, res) => {
    const { picked } = parseWith(pickSchema, req.body);
    const { collections } = await loadCollections(dir);

    const everyPickedHasAFile = picked.every((code) =>
      collections.some((collection) => collection.code === code && collection.available),
    );

    if (!everyPickedHasAFile) {
      throw new HttpError(HTTP_BAD_REQUEST, 'collection-missing');
    }

    await settings.set({ picked: [...new Set(picked)] });
    await afterCollectionChoice();
    res.json(await status());
  });

  return { host, buildGameDeck, catalog: current };
};
