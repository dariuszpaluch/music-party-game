import express from 'express';
import { constants } from 'http2';

import { HttpError } from '../core';
import type { SongCovers } from './songCovers';

/** The covers from Song files. No key: every screen of the Reveal can show one, and only the random id opens it. */
export const createCoverRoutes = (covers: Pick<SongCovers, 'read'>): express.Router =>
  express.Router().get('/covers/:coverId', (req, res) => {
    const cover = covers.read(req.params.coverId);

    if (cover === null) {
      throw new HttpError(constants.HTTP_STATUS_NOT_FOUND, 'not-found');
    }

    res.set({
      'Cache-Control': 'private, no-cache',
      'Content-Type': cover.type,
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(Buffer.from(cover.bytes));
  });
