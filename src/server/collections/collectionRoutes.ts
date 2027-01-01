import type { Response } from 'express';
import { constants } from 'http2';
import { z } from 'zod';

import type { Song, CollectionPickStatus, CollectionCode, CollectionStatus } from '../../shared/collections';
import type { HostSender } from '../../shared/hostActions';
import { HttpError, KvDocument, parseWith, type Kv } from '../core';
import type { HostActionRoutes } from '../player/hostActionRoutes';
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

const forPhoneHost = ({
  folderFound,
  collections,
  picked,
  deckSize,
  isSpotifyNeeded,
}: CollectionPickStatus): CollectionPickStatus => ({
  folderFound,
  collections: collections.map(({ code, name, color, icon, available, broken, cards }) => ({
    code,
    name,
    color,
    icon,
    available,
    broken,
    cards,
  })),
  picked,
  deckSize,
  isSpotifyNeeded,
});

const pickSchema = z.object({ code: z.string(), isChosen: z.boolean() });
const settingsSchema = z.object({ picked: z.array(z.string()).nullable() });
type CollectionPickSettings = z.infer<typeof settingsSchema>;

const pickedOf = (
  { picked: saved }: CollectionPickSettings,
  collections: readonly Pick<LoadedCollection, 'code' | 'available'>[],
): CollectionCode[] => {
  const available = collections.filter((collection) => collection.available).map(({ code }) => code);

  return saved === null
    ? available.slice(0, 1)
    : savedCodes(saved, collections).filter((code) => available.includes(code));
};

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
  const settings = new KvDocument<CollectionPickSettings>(store, 'collections', {
    schema: settingsSchema,
    defaults: () => ({
      picked: null,
    }),
  });

  const current = async () => {
    const loaded = await loadCollections(dir, { hasSongFiles });
    loaded.collections = applyEdits(loaded.collections, await edits());

    return { ...loaded, picked: pickedOf(await settings.get(), loaded.collections) };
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

  const switchedOnSongs = async (): Promise<Song[]> => {
    const { collections, picked } = await current();
    const isChosen = ({ code }: LoadedCollection): boolean => picked.includes(code);
    const pickedFirst = [...collections.filter(isChosen), ...collections.filter((collection) => !isChosen(collection))];

    return buildDeck(
      pickedFirst,
      pickedFirst.map(({ code }) => code),
      Math.random,
      await switchedOff(),
    ).cards;
  };

  const sendStatus = async (res: Response, by: HostSender): Promise<void> => {
    const forTv = await status();
    res.json(by === 'tv' ? forTv : forPhoneHost(forTv));
  };

  const addHostActions = (hostActions: HostActionRoutes): void => {
    hostActions.add('readCollections', (_req, res, { by }) => sendStatus(res, by));
    hostActions.add('chooseCollections', async (req, res, { by, checkSender }) => {
      const { code, isChosen } = parseWith(pickSchema, req.body);
      const { collections } = await loadCollections(dir, { hasSongFiles });

      const isAvailable = collections.some((collection) => collection.code === code && collection.available);

      if (isChosen && !isAvailable) {
        throw new HttpError(constants.HTTP_STATUS_BAD_REQUEST, 'collection-missing');
      }

      await settings.update(async (saved) => {
        await checkSender();
        const others = pickedOf(saved, collections).filter((picked) => picked !== code);

        return { picked: isChosen ? [...others, code] : others };
      });
      await afterCollectionChoice();
      await sendStatus(res, by);
    });
  };

  return {
    addHostActions,
    buildGameDeck,
    /**
     * Every Song of the folder that is not a Switched-off song, in no order, whatever Collections are picked. A Song in
     * several files has the title and the artist of a picked one.
     */
    switchedOnSongs,
    catalog: current,
  };
};
