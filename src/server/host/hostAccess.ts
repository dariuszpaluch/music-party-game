// The host screen is open only with the host key: the host link `/host?key=<key>` sets a cookie, so the browser
// remembers it. Guests never get the key, so they get 403.
import { HttpError } from '@home/core';
import { timingSafeEqual } from 'crypto';
import type { Request, RequestHandler, Response } from 'express';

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

/** Small dark page for a guest who opened the host screen by mistake. Plain HTML: no bundle for a refused visitor. */
const FORBIDDEN_PAGE = `<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Music Party</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;background:#0E0F1A;color:#F4F4FA;font:18px/1.5 Inter,system-ui,sans-serif;text-align:center}
main{max-width:30rem}p{margin:0 0 12px}.en{color:#A9AABF}
a{display:inline-block;margin-top:12px;padding:12px 24px;border-radius:999px;background:#F4F4FA;color:#0E0F1A;font-weight:700;text-decoration:none}
</style></head><body><main data-testid="host-forbidden">
<p>Ten ekran jest tylko dla gospodarza gry. Chcesz zagrać? Dołącz z telefonu.</p>
<p class="en">This screen is for the host only. Want to play? Join from your phone.</p>
<a href="/">Dołącz do gry / Join the game</a>
</main></body></html>`;

/**
 * Refuses a request: the page gets a small HTML page, the API gets JSON.
 * @param req - Request.
 * @param res - Response.
 * @throws HttpError 403 for an API route.
 */
const deny = (req: Request, res: Response): void => {
  if (req.originalUrl.startsWith('/api')) throw new HttpError(HTTP_FORBIDDEN, 'host-only');
  res.status(HTTP_FORBIDDEN).type('html').send(FORBIDDEN_PAGE);
};

/**
 * Host guards for one key.
 * @param hostKey - `MUSIC_PARTY_HOST_KEY`.
 * @returns `requireHost` for the host API and `hostLink` for `GET /host`.
 */
export const createHostAccess = (hostKey: string) => {
  /** Passes a request with the host cookie, answers 403 to anyone else. */
  const requireHost: RequestHandler = (req, res, next) => {
    if (!sameKey(hostCookieOf(req), hostKey)) return deny(req, res);
    next();
  };

  /** `GET /host?key=`: a right key sets the cookie and opens `/host` without the key in the address. */
  const hostLink: RequestHandler = (req, res, next) => {
    const key = typeof req.query.key === 'string' ? req.query.key : undefined;
    if (key === undefined) return next();
    if (!sameKey(key, hostKey)) return deny(req, res);
    res.cookie(HOST_COOKIE, key, { httpOnly: true, sameSite: 'lax', maxAge: COOKIE_MAX_AGE_MS, path: '/' });
    res.redirect(HTTP_SEE_OTHER, '/host');
  };

  return { requireHost, hostLink };
};
