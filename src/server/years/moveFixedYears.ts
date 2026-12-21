import { z } from 'zod';

import { writeFixedYear } from '../collections/fixedYear';
import type { Kv } from '../core';
import { readSavedData, SAVED_RENAMES } from '../core/kv/savedData';

const KEY = 'years';

const savedYearsSchema = z.record(z.string(), z.object({ year: z.number().int(), status: z.string() }).passthrough());

const describeError = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * Moves each Fixed year of the old kv key `years` into its collection files, with the `year_checked` mark, and then
 * deletes the key. When a write fails, the key stays and `log` gets the reason, so the next start tries again.
 */
export const moveFixedYears = async ({
  store,
  dir,
  log,
}: {
  store: Pick<Kv, 'get' | 'delete'>;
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

  for (const [spotifyId, { year }] of fixed) {
    try {
      if (!(await writeFixedYear(dir, spotifyId, year))) {
        log(`Fixed year ${year} of ${spotifyId} has no row in a collection file that is not printed: it is dropped.`);
      }
    } catch (error) {
      log(`Fixed years stay in the kv key "${KEY}": ${describeError(error)}`);

      return;
    }
  }

  await store.delete(KEY);
};
