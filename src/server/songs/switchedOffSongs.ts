import { z } from 'zod';

import { KvDocument, type Kv } from '../core';

const switchedOffSchema = z.array(z.string());

export type SwitchedOffSongs = ReturnType<typeof createSwitchedOffSongs>;

export const createSwitchedOffSongs = ({ store }: { store: Kv }) => {
  const doc = new KvDocument<string[]>(store, 'switchedOffSongs', switchedOffSchema, () => []);

  return {
    list: (): Promise<string[]> => doc.get(),
    add: async (...spotifyIds: string[]): Promise<void> => {
      await doc.update((ids) => [...new Set([...ids, ...spotifyIds])]);
    },
    remove: async (...spotifyIds: string[]): Promise<void> => {
      await doc.update((ids) => ids.filter((id) => !spotifyIds.includes(id)));
    },
  };
};
