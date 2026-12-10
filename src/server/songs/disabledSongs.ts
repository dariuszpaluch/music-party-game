import { KvDocument, type Kv } from '@home/core';
import { z } from 'zod';

/** The songs switched off for good, as Spotify track ids (the `trackId` of a deck card). */
const disabledSchema = z.array(z.string());

/** Read, add and remove the disabled songs. */
export type DisabledSongs = ReturnType<typeof createDisabledSongs>;

/**
 * The list of disabled songs. It lives in its own kv key `disabledSongs`, so it outlives a game; every deck built
 * later leaves these songs out.
 * @param options - The app kv store.
 * @returns `list` (the track ids), `add` and `remove` (both change nothing for an id that is already in or out).
 */
export const createDisabledSongs = ({ store }: { store: Kv }) => {
  const doc = new KvDocument<string[]>(store, 'disabledSongs', disabledSchema, () => []);
  return {
    list: (): Promise<string[]> => doc.get(),
    add: async (trackId: string): Promise<void> => {
      await doc.update((ids) => (ids.includes(trackId) ? ids : [...ids, trackId]));
    },
    remove: async (trackId: string): Promise<void> => {
      await doc.update((ids) => ids.filter((id) => id !== trackId));
    },
  };
};
