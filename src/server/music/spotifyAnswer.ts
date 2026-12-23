import type { z } from 'zod';

import { MusicError } from './musicPlayer';

/** Null when the body is not JSON or has another shape. It does not check the status. */
export const answerOf = async <T>(res: Response, schema: z.ZodType<T>): Promise<T | null> => {
  const parsed = schema.safeParse(await res.json().catch(() => undefined));

  return parsed.success ? parsed.data : null;
};

/** Throws `MusicError('failed')` where `answerOf` gives null. */
export const requiredAnswerOf = async <T>(res: Response, schema: z.ZodType<T>): Promise<T> => {
  const answer = await answerOf(res, schema);

  if (answer === null) {
    throw new MusicError('failed');
  }

  return answer;
};
