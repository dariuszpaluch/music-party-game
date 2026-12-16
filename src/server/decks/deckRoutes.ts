import express from 'express';
import { z } from 'zod';

import type { DeckCard, DecksStatus, EditionCode } from '../../shared/decks';
import type { YearsMap } from '../../shared/years';
import { HttpError, KvDocument, parseWith, type Kv } from '../core';
import type { SongEdits } from '../songs/songEdits';
import { applyEdits } from '../songs/songEdits';
import { buildDeck } from './buildDeck';
import { loadEditions, savedCodes } from './loadEditions';

const HTTP_BAD_REQUEST = 400;

const pickSchema = z.object({ picked: z.array(z.string()) });
/** The host's picked editions, saved in the kv key `decks`. `null`: not chosen yet, so the first edition is picked. */
const settingsSchema = z.object({ picked: z.array(z.string()).nullable() });
type DeckSettings = z.infer<typeof settingsSchema>;

export const createDecks = ({
  store,
  dir,
  years,
  disabled,
  edits,
}: {
  store: Kv;
  dir: string;
  years: () => Promise<YearsMap>;
  disabled: () => Promise<string[]>;
  edits: () => Promise<SongEdits>;
}) => {
  const settings = new KvDocument<DeckSettings>(store, 'decks', settingsSchema, () => ({ picked: null }));

  /** Picked editions that have a file now (a file can vanish after the pick was saved). */
  const current = async () => {
    const loaded = await loadEditions(dir);
    loaded.editions = applyEdits(loaded.editions, await edits());
    const available = loaded.editions.filter((edition) => edition.available).map(({ code }) => code);
    const saved = (await settings.get()).picked;
    const picked =
      saved === null
        ? available.slice(0, 1)
        : savedCodes(saved, loaded.editions).filter((code) => available.includes(code));
    return { ...loaded, picked };
  };

  const status = async (): Promise<DecksStatus> => {
    const { folderFound, editions, picked } = await current();
    const off = await disabled();
    const { cards, skipped } = buildDeck(editions, picked, Math.random, await years(), off);
    return {
      folderFound,
      editions: editions.map(({ rows, skipped: left, ...edition }) => ({
        ...edition,
        // Songs switched off in the song list do not count: the tile says how many can be played
        cards: rows.filter(({ trackId }) => !off.includes(trackId)).length,
        skipped: left,
      })),
      picked,
      deckSize: cards.length,
      skipped,
    };
  };

  const buildGameDeck = async (
    random: () => number = Math.random,
  ): Promise<{ cards: DeckCard[]; skipped: number; picked: EditionCode[]; names: string[] }> => {
    const { editions, picked } = await current();
    const names = editions.filter(({ code }) => picked.includes(code)).map(({ name }) => name);
    return { ...buildDeck(editions, picked, random, await years(), await disabled()), picked, names };
  };

  const host = express.Router();
  host.get('/decks', async (_req, res) => void res.json(await status()));
  host.post('/decks', express.json(), async (req, res) => {
    const { picked } = parseWith(pickSchema, req.body);
    const { editions } = await loadEditions(dir);
    // The picked ones are all valid when each has a file
    if (!picked.every((code) => editions.some((edition) => edition.code === code && edition.available))) {
      throw new HttpError(HTTP_BAD_REQUEST, 'deck-missing');
    }
    await settings.set({ picked: [...new Set(picked)] });
    res.json(await status());
  });
  return { host, buildGameDeck, catalog: current };
};
