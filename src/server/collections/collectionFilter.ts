import { z } from 'zod';

import type { CollectionCode } from '../../shared/collections';
import type { SongCollectionFilter } from '../../shared/songs';
import type { LoadedCollection } from './loadCollections';

const MAX_FILTER_LENGTH = 100;

export const collectionFilterSchema = z.string().max(MAX_FILTER_LENGTH) satisfies z.ZodType<SongCollectionFilter>;

/** `picked`: the codes of the picked Collections that are available. */
export type PickedCollections = { collections: LoadedCollection[]; picked: CollectionCode[] };

/** Empty for a code that no Collection has. */
export const findFilteredCollections = (
  { collections, picked }: PickedCollections,
  filter: SongCollectionFilter,
): LoadedCollection[] =>
  collections.filter(({ code, available }) => {
    if (filter === 'all') {
      return available;
    }

    if (filter === 'picked') {
      return picked.includes(code);
    }

    return code === filter;
  });

/** The Spotify ids of the Songs in the Collections of `filter`. */
export const findFilteredIds = (catalog: PickedCollections, filter: SongCollectionFilter): Set<string> =>
  new Set(findFilteredCollections(catalog, filter).flatMap(({ rows }) => rows.map(({ spotifyId }) => spotifyId)));
