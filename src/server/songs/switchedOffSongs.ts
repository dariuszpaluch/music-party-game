import { z } from 'zod';

import { KvDocument, type Kv } from '../core';

const switchedOffSchema = z.array(z.string());

export type SwitchedOffSongs = ReturnType<typeof createSwitchedOffSongs>;

export const createSwitchedOffSongs = ({ store }: { store: Kv }) => {
  const doc = new KvDocument<string[]>(store, 'switchedOffSongs', switchedOffSchema, () => []);

  return {
    list: (): Promise<string[]> => doc.get(),
    add: async (spotifyId: string): Promise<void> => {
      await doc.update((ids) => (ids.includes(spotifyId) ? ids : [...ids, spotifyId]));
    },
    remove: async (spotifyId: string): Promise<void> => {
      await doc.update((ids) => ids.filter((id) => id !== spotifyId));
    },
  };
};
