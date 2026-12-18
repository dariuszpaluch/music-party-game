import { z } from 'zod';

import { KvDocument, type Kv } from '../core';
import type { LoadedEdition } from '../decks/loadEditions';

const editsSchema = z.record(z.string(), z.object({ title: z.string().optional(), artist: z.string().optional() }));
/** A field is there only when the host changed it: the rest may be Spotify data, which must not be kept. */
export type SongEdits = z.infer<typeof editsSchema>;

export type SongEditsStore = ReturnType<typeof createSongEdits>;

export const createSongEdits = ({ store }: { store: Kv }) => {
  const doc = new KvDocument<SongEdits>(store, 'songEdits', editsSchema, () => ({}));

  return {
    get: (): Promise<SongEdits> => doc.get(),
    set: async (trackId: string, edit: SongEdits[string]): Promise<void> => {
      await doc.update((edits) => ({ ...edits, [trackId]: { ...edits[trackId], ...edit } }));
    },
  };
};

export const applyEdits = (editions: LoadedEdition[], edits: SongEdits): LoadedEdition[] =>
  editions.map((edition) => ({
    ...edition,
    rows: edition.rows.map((row) => ({ ...row, ...edits[row.trackId] })),
  }));
