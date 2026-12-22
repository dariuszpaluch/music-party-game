import express from 'express';
import { z } from 'zod';

import { collectionFilterSchema } from '../collections/collectionFilter';
import { parseWith } from '../core';
import type { YearCheck } from './yearCheck';

const checkSchema = z.union([
  z.strictObject({ spotifyIds: z.array(z.string().max(40)).max(5_000) }),
  z.strictObject({ collection: collectionFilterSchema.default('all') }),
]);

export const createYearRoutes = (yearCheck: Pick<YearCheck, 'status' | 'start' | 'stop'>) => {
  const host = express.Router();
  host.get('/years', async (_req, res) => void res.json(await yearCheck.status()));
  host.post('/years/check', async (req, res) => {
    await yearCheck.start(parseWith(checkSchema, req.body ?? {}));
    res.json(await yearCheck.status());
  });
  host.post('/years/stop', async (_req, res) => {
    yearCheck.stop();
    res.json(await yearCheck.status());
  });

  return { host };
};
