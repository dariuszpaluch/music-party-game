import { z } from 'zod';

import { KvDocument, type Kv } from '../core';

const savedYearCheckSchema = z
  .object({
    chosenIds: z.array(z.string()),
    waitingIds: z.array(z.string()),
    askedSongs: z.number().int().min(0),
  })
  .nullable();

/**
 * What a run still has to check, as ids of Songs in the order of the check. `chosenIds`: the songs that the host chose.
 * `askedSongs`: how many songs the run asked AI about. null: no run is open.
 */
export type SavedYearCheck = z.infer<typeof savedYearCheckSchema>;

export const createSavedYearCheck = (store: Kv): KvDocument<SavedYearCheck> =>
  new KvDocument(store, 'yearCheck', { schema: savedYearCheckSchema, defaults: () => null });
