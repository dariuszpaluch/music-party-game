import { z } from 'zod';

import type { LoadedCollection } from '../collections/loadCollections';
import { KvDocument, type Kv } from '../core';

const editsSchema = z.record(z.string(), z.object({ title: z.string().optional(), artist: z.string().optional() }));
/** A field is there only when the host changed it: the rest may be Spotify data, which must not be kept. */
export type SongEdits = z.infer<typeof editsSchema>;

export type SongEditsStore = ReturnType<typeof createSongEdits>;

export const createSongEdits = ({ store }: { store: Kv }) => {
  const doc = new KvDocument<SongEdits>(store, 'songEdits', { schema: editsSchema, defaults: () => ({}) });

  return {
    get: (): Promise<SongEdits> => doc.get(),
    set: async (songId: string, edit: SongEdits[string]): Promise<void> => {
      await doc.update((edits) => ({ ...edits, [songId]: { ...edits[songId], ...edit } }));
    },
  };
};

export const applyEdits = (collections: LoadedCollection[], edits: SongEdits): LoadedCollection[] =>
  collections.map((collection) => ({
    ...collection,
    rows: collection.rows.map((row) => ({ ...row, ...edits[row.songId] })),
  }));
