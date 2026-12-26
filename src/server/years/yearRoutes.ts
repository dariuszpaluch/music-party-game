import express from 'express';
import { z } from 'zod';

import type { YearAiState, YearsStatus } from '../../shared/years';
import { collectionFilterSchema } from '../collections/collectionFilter';
import { parseWith } from '../core';
import type { YearCheck } from './yearCheck';

const checkSchema = z.union([
  z.strictObject({ spotifyIds: z.array(z.string().max(40)).max(5_000) }),
  z.strictObject({ collection: collectionFilterSchema.default('all') }),
]);

export const createYearRoutes = (
  yearCheck: Pick<YearCheck, 'status' | 'start' | 'stop' | 'askMoreAi'>,
  ai: YearAiState,
) => {
  const status = async (): Promise<YearsStatus> => ({ ...(await yearCheck.status()), ai });
  const host = express.Router();
  host.get('/years', async (_req, res) => void res.json(await status()));
  host.post('/years/check', async (req, res) => {
    await yearCheck.start(parseWith(checkSchema, req.body ?? {}));
    res.json(await status());
  });
  host.post('/years/more-ai', async (_req, res) => {
    await yearCheck.askMoreAi();
    res.json(await status());
  });
  host.post('/years/stop', async (_req, res) => {
    yearCheck.stop();
    res.json(await status());
  });

  return { host };
};
