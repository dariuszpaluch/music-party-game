import { KvDocument, type Kv } from '@home/core';
import { z } from 'zod';

const disabledSchema = z.array(z.string());

export type DisabledSongs = ReturnType<typeof createDisabledSongs>;

/** Lives in its own kv key, so it outlives a game. `add` and `remove` change nothing for an id that is already in or out. */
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
