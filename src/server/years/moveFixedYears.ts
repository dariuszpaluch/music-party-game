import { readdir } from 'fs/promises';
import { z } from 'zod';

import { writeConfirmedYear } from '../collections/confirmedYear';
import type { Kv } from '../core';
import { readSavedData, SAVED_RENAMES, toSavedData } from '../core/kv/savedData';

const KEY = 'years';

const savedYearsSchema = z.record(z.string(), z.object({ year: z.number().int(), status: z.string() }));

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Moves each Fixed year of the old kv key `years` into its collection files, with the status `confirmed`. A song that
 * already has a `confirmed` year keeps it: the host chose that year later. The key
 * then keeps only the Fixed years that no file took, and is deleted when none is left (its Original years go with it).
 * `log` gets each Fixed year that no file took. When the folder has no collection file or a write fails, the key
 * stays as it was and `log` gets the reason, so the next start tries again.
 */
export const moveFixedYears = async ({
  store,
  dir,
  log,
}: {
  store: Pick<Kv, 'get' | 'put' | 'delete'>;
  dir: string;
  log: (message: string) => void;
}): Promise<void> => {
  const saved = await store.get<unknown>(KEY);

  if (!saved) {
    return;
  }

  const fixed = Object.entries(savedYearsSchema.parse(readSavedData(saved.value, SAVED_RENAMES.years))).filter(
    ([, entry]) => entry.status === 'fixed',
  );
  const kept: typeof fixed = [];

  try {
    if (!(await readdir(dir)).some((name) => name.endsWith('.csv'))) {
      log(`Fixed years stay in the kv key "${KEY}": the folder ${dir} has no collection file. Is the folder mounted?`);

      return;
    }

    for (const [spotifyId, entry] of fixed) {
      if (!(await writeConfirmedYear({ dir, spotifyId, year: entry.year, olderConfirmedYear: 'keep' }))) {
        log(
          `Fixed year ${entry.year} of ${spotifyId} has no row in a collection file: it stays in the kv key "${KEY}".`,
        );
        kept.push([spotifyId, entry]);
      }
    }
  } catch (error) {
    log(`Fixed years stay in the kv key "${KEY}": ${describeError(error)}`);

    return;
  }

  await (kept.length ? store.put(KEY, toSavedData(Object.fromEntries(kept), SAVED_RENAMES.years)) : store.delete(KEY));
};
