import express from 'express';
import { constants } from 'http2';
import { z } from 'zod';

import type { SongFileReport } from '../../shared/music';
import { HttpError, parseWith } from '../core';
import type { SongCovers } from './songCovers';
import type { TvSource } from './tvSource';

const MAX_DURATION_MS = 24 * 60 * 60 * 1000;

const tvId = z.uuid();

const reportSchema: z.ZodType<SongFileReport> = z.discriminatedUnion('result', [
  z.object({
    tvId,
    result: z.literal('playing'),
    durationMs: z.number().int().positive().max(MAX_DURATION_MS).nullable(),
  }),
  z.object({ tvId, result: z.enum(['blocked', 'failed']) }),
]);

const notFound = (): HttpError => new HttpError(constants.HTTP_STATUS_NOT_FOUND, 'not-found');

const isRangeProblem = (error: Error): boolean =>
  'status' in error && error.status === constants.HTTP_STATUS_RANGE_NOT_SATISFIABLE;

/** The audio and the answers of the TV pages. Only the `playId` that plays now works. An error never names the file. */
export const createSongFileRoutes = (source: Pick<TvSource, 'audioPath' | 'report'>): express.Router => {
  const router = express.Router();

  router.get('/song-files/:playId', (req, res, next) => {
    const file = source.audioPath(req.params.playId);

    if (file === null) {
      throw notFound();
    }

    res.set('Cache-Control', 'private, no-cache');
    res.sendFile(file, { cacheControl: false, dotfiles: 'allow' }, (error?: Error) => {
      if (!error || res.headersSent) {
        return;
      }

      next(
        isRangeProblem(error)
          ? new HttpError(constants.HTTP_STATUS_RANGE_NOT_SATISFIABLE, 'range-not-satisfiable')
          : notFound(),
      );
    });
  });

  router.post('/song-files/:playId/report', (req, res) => {
    if (!source.report(req.params.playId, parseWith(reportSchema, req.body))) {
      throw notFound();
    }

    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  return router;
};

/** The covers from Song files. No key: every screen of the Reveal can show one, and only the random id opens it. */
export const createCoverRoutes = (covers: Pick<SongCovers, 'read'>): express.Router =>
  express.Router().get('/covers/:coverId', (req, res) => {
    const cover = covers.read(req.params.coverId);

    if (cover === null) {
      throw notFound();
    }

    res.set({
      'Cache-Control': 'private, no-cache',
      'Content-Type': cover.type,
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(Buffer.from(cover.bytes));
  });
