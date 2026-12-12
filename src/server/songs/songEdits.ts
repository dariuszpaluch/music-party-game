import { KvDocument, type Kv } from '@home/core';
import { z } from 'zod';

import type { LoadedEdition } from '../decks/loadEditions';

/** The host's own title and artist for a song, by Spotify track id. The CSV files stay as they are. */
const editsSchema = z.record(z.string(), z.object({ title: z.string(), artist: z.string() }));
export type SongEdits = z.infer<typeof editsSchema>;

/** Read and change the song edits. */
export type SongEditsStore = ReturnType<typeof createSongEdits>;

/**
 * The edited titles and artists, in their own kv key `songEdits`.
 * @param options - The app kv store.
 * @returns `get` (all edits) and `set` (one song).
 */
export const createSongEdits = ({ store }: { store: Kv }) => {
  const doc = new KvDocument<SongEdits>(store, 'songEdits', editsSchema, () => ({}));
  return {
    get: (): Promise<SongEdits> => doc.get(),
    set: async (trackId: string, edit: SongEdits[string]): Promise<void> => {
      await doc.update((edits) => ({ ...edits, [trackId]: edit }));
    },
  };
};

/**
 * Puts the host's edits over the CSV rows. This is the one place where tracks get their edited text, so the deck, the
 * song list, the answer check, the reveal and the screens all see the same title and artist.
 * @param editions - The loaded editions.
 * @param edits - The saved edits.
 * @returns the editions with the edited rows; the input is not changed.
 */
export const applyEdits = (editions: LoadedEdition[], edits: SongEdits): LoadedEdition[] =>
  editions.map((edition) => ({
    ...edition,
    rows: edition.rows.map((row) => ({ ...row, ...edits[row.trackId] })),
  }));
