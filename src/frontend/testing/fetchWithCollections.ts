import type { CollectionPickStatus } from '../../shared/collections';

/** One picked Collection, one that is not picked, one with a damaged file and an empty one. */
export const SOME_COLLECTIONS: CollectionPickStatus = {
  folderFound: true,
  collections: [
    { code: 'rock', name: 'Rock', color: '#FFD23F', icon: 'vinyl', available: true, broken: false, cards: 40 },
    { code: 'pop', name: 'Pop', color: '#DBC8A6', icon: 'vinyl', available: true, broken: false, cards: 2 },
    { code: 'jazz', name: 'Jazz', color: '#FFA43A', icon: 'vinyl', available: false, broken: true, cards: 0 },
    { code: 'empty', name: 'Empty', color: '#FFA43A', icon: 'vinyl', available: false, broken: false, cards: 0 },
  ],
  picked: ['rock'],
  deckSize: 40,
  isSpotifyNeeded: true,
};

/** A `fetch` that answers each read of the Collections by itself. Every other request goes to `others`. */
export const fetchWithCollections =
  (others: typeof fetch, collections: () => CollectionPickStatus = () => SOME_COLLECTIONS): typeof fetch =>
  async (input, init) =>
    String(input).endsWith('/collections') && init?.method === undefined
      ? ({ ok: true, json: async () => collections() } as Response)
      : others(input, init);
