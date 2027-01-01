import { z } from 'zod';

import { KvDocument, type Kv } from '../core';

const switchedOffSchema = z.array(z.string());

export type SwitchedOffSongs = ReturnType<typeof createSwitchedOffSongs>;

export const createSwitchedOffSongs = ({ store, onSave }: { store: Kv; onSave?: () => void }) => {
  const doc = new KvDocument<string[]>(store, 'switchedOffSongs', {
    schema: switchedOffSchema,
    defaults: () => [],
    onSave,
  });

  return {
    list: (): Promise<string[]> => doc.get(),
    add: async (...songIds: string[]): Promise<void> => {
      await doc.update((ids) => [...new Set([...ids, ...songIds])]);
    },
    remove: async (...songIds: string[]): Promise<void> => {
      await doc.update((ids) => ids.filter((id) => !songIds.includes(id)));
    },
  };
};
