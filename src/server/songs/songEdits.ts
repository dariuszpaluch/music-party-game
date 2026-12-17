import { z } from 'zod';

import { KvDocument, type Kv } from '../core';
import type { LoadedEdition } from '../decks/loadEditions';

/**
 * The host's own title and artist for a song, by Spotify track id. The CSV files stay as they are. A field is there
 * only when the host changed it: the rest of a song with only a link is Spotify data, which must not be kept.
 */
const editsSchema = z.record(z.string(), z.object({ title: z.string().optional(), artist: z.string().optional() }));
export type SongEdits = z.infer<typeof editsSchema>;

export type SongEditsStore = ReturnType<typeof createSongEdits>;

export const createSongEdits = ({ store }: { store: Kv }) => {
  const doc = new KvDocument<SongEdits>(store, 'songEdits', editsSchema, () => ({}));

  return {
    get: (): Promise<SongEdits> => doc.get(),
    /** Adds the changed fields to the earlier edit of the song. */
    set: async (trackId: string, edit: SongEdits[string]): Promise<void> => {
      await doc.update((edits) => ({ ...edits, [trackId]: { ...edits[trackId], ...edit } }));
    },
  };
};

/** The one place where tracks get their edited text, so the deck, the song list, the answer check, the reveal and the screens see the same text. */
export const applyEdits = (editions: LoadedEdition[], edits: SongEdits): LoadedEdition[] =>
  editions.map((edition) => ({
    ...edition,
    rows: edition.rows.map((row) => ({ ...row, ...edits[row.trackId] })),
  }));
