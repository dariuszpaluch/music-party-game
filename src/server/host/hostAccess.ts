// The host screen is open only with the host key: the host link `/host?key=<key>` sets a cookie, so the browser
// remembers it. Guests never get the key, so they get 403.
import { HttpError } from '@home/core';
import { timingSafeEqual } from 'crypto';
import type { Request, RequestHandler } from 'express';

export const HOST_COOKIE = 'music-party-host';
const HTTP_FORBIDDEN = 403;
const HTTP_SEE_OTHER = 303;
const COOKIE_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * Compares two secrets in constant time.
 * @param given - Value from the request.
 * @param key - The host key.
 * @returns true when they are equal.
 */
const sameKey = (given: string | undefined, key: string): boolean => {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Reads the host cookie.
 * @param req - Request.
 * @returns the cookie value, if any.
 */
const hostCookieOf = (req: Request): string | undefined => {
  const match = req.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${HOST_COOKIE}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : undefined;
};

/**
 * Host guards for one key.
 * @param hostKey - `MUSIC_PARTY_HOST_KEY`.
 * @returns `requireHost` for the host API and `hostLink` for `GET /host`.
 */
export const createHostAccess = (hostKey: string) => {
  /** Passes a request with the host cookie, answers 403 to anyone else. */
  const requireHost: RequestHandler = (req, _res, next) => {
    if (!sameKey(hostCookieOf(req), hostKey)) throw new HttpError(HTTP_FORBIDDEN, 'host-only');
    next();
  };

  /** `GET /host?key=`: a right key sets the cookie and opens `/host` without the key in the address. */
  const hostLink: RequestHandler = (req, res, next) => {
    const key = typeof req.query.key === 'string' ? req.query.key : undefined;
    if (key === undefined) return next();
    if (!sameKey(key, hostKey)) throw new HttpError(HTTP_FORBIDDEN, 'host-only');
    res.cookie(HOST_COOKIE, key, { httpOnly: true, sameSite: 'lax', maxAge: COOKIE_MAX_AGE_MS, path: '/' });
    res.redirect(HTTP_SEE_OTHER, '/host');
  };

  return { requireHost, hostLink };
};
