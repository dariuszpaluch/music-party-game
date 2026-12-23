import { createHash, timingSafeEqual } from 'crypto';
import express, { type Request, type RequestHandler } from 'express';
import { constants } from 'http2';
import { z } from 'zod';

import { parseWith } from '../core';
import { readCookie, secretCookieOptions } from './cookies';
import { MAX_HOST_KEY_TRIES_PER_MINUTE, MINUTE_MS } from './limits';
import { createWindowLimit } from './windowLimit';

export const HOST_KEY_COOKIE = 'mp_host_key';
const HOST_KEY_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/** Constant time. Compare keys only with this, never with `===`. */
export const hostKeyMatches = (given: unknown, key: string): boolean =>
  typeof given === 'string' && timingSafeEqual(digest(given), digest(key));

export const hostKeyHeld = (req: Request, key: string | undefined): boolean =>
  key === undefined || hostKeyMatches(readCookie(req, HOST_KEY_COOKIE), key);

export const requireHostKey =
  (key: string | undefined): RequestHandler =>
  (req, res, next) =>
    hostKeyHeld(req, key) ? next() : void res.status(constants.HTTP_STATUS_UNAUTHORIZED).json({ error: 'host-key' });

const keySchema = z.object({ key: z.string().max(500) });

/** Without a configured key it does nothing (204). */
export const createHostKeyRoutes = (key: string | undefined, now: () => number = Date.now): express.Router => {
  const tries = createWindowLimit(MAX_HOST_KEY_TRIES_PER_MINUTE, MINUTE_MS, now);
  const router = express.Router();
  router.post('/host-key', (req, res) => {
    if (key === undefined) {
      return void res.status(constants.HTTP_STATUS_NO_CONTENT).end();
    }

    if (!tries.take()) {
      return void res.status(constants.HTTP_STATUS_TOO_MANY_REQUESTS).json({ error: 'too-many-tries' });
    }

    if (!hostKeyMatches(parseWith(keySchema, req.body).key, key)) {
      return void res.status(constants.HTTP_STATUS_UNAUTHORIZED).json({ error: 'wrong-key' });
    }

    res.cookie(HOST_KEY_COOKIE, key, {
      ...secretCookieOptions,
      path: '/',
      maxAge: HOST_KEY_MAX_AGE_MS,
    });
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  return router;
};
