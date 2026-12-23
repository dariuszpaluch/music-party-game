import type { z } from 'zod';

import { MusicError } from './musicPlayer';

/** Null when the body is not JSON or has another shape. It does not check the status. */
export const bodyOf = async <T>(res: Response, schema: z.ZodType<T>): Promise<T | null> => {
  const parsed = schema.safeParse(await res.json().catch(() => undefined));

  return parsed.success ? parsed.data : null;
};

/** Throws `MusicError('failed')` where `bodyOf` gives null. */
export const requiredBodyOf = async <T>(res: Response, schema: z.ZodType<T>): Promise<T> => {
  const body = await bodyOf(res, schema);

  if (body === null) {
    throw new MusicError('failed');
  }

  return body;
};
