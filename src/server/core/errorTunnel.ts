import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';

import { ERROR_TUNNEL_PATH, parseDsn } from './errorTracking';

/** Largest envelope the tunnel takes. A browser event with breadcrumbs is a few kB. */
export const ERROR_TUNNEL_LIMIT_BYTES = 200 * 1024;
/** Requests per minute and IP. The DSN is public, so anyone can call the tunnel. */
export const ERROR_TUNNEL_RATE_PER_MINUTE = 30;
/** How long GlitchTip may take to answer. */
export const ERROR_TUNNEL_TIMEOUT_MS = 5000;
const NEWLINE = 0x0a;
const MINUTE_MS = 60_000;
const HTTP_BAD_REQUEST = 400;
const HTTP_BAD_GATEWAY = 502;
const HTTP_GATEWAY_TIMEOUT = 504;
// The SDK reads these two headers to back off when GlitchTip limits it
const BACKOFF_HEADERS = ['retry-after', 'x-sentry-rate-limits'];

type Fetch = typeof fetch;

export type ErrorTunnelOptions = {
  /** Fetch function (a test passes a mock). */
  fetchImpl?: Fetch;
  /** Allowed requests per minute and IP. */
  ratePerMinute?: number;
  /** Timeout of the request to GlitchTip. */
  timeoutMs?: number;
};

/**
 * URL of the envelope endpoint for a DSN. A path prefix is kept:
 * `http://key@host:3000/prefix/1` -> `http://host:3000/prefix/api/1/envelope/`.
 */
export const envelopeUrl = (dsn: string): string => {
  const parsed = parseDsn(dsn);

  if (!parsed) {
    throw new Error('Invalid DSN');
  }

  const { protocol, host, port, pathPrefix, projectId } = parsed;

  return `${protocol}://${host}${port ? `:${port}` : ''}${pathPrefix}/api/${projectId}/envelope/`;
};

/**
 * Reads the DSN from the first line (the header) of a Sentry envelope.
 * @param body - Raw envelope.
 * @returns the DSN, or undefined when the header is missing or not JSON.
 */
export const envelopeDsn = (body: Buffer): string | undefined => {
  const end = body.indexOf(NEWLINE);

  try {
    const header: unknown = JSON.parse(body.subarray(0, end === -1 ? body.length : end).toString('utf8'));

    if (typeof header !== 'object' || header === null || !('dsn' in header)) {
      return undefined;
    }

    return typeof header.dsn === 'string' ? header.dsn : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Copies the back-off headers of GlitchTip's answer to the browser's answer.
 * @param from - Answer of GlitchTip.
 * @param to - Answer to the browser.
 */
const copyBackoffHeaders = (from: Response, to: express.Response): void => {
  for (const name of BACKOFF_HEADERS) {
    const value = from.headers.get(name);

    if (value) {
      to.setHeader(name, value);
    }
  }
};

/**
 * Router with `POST /api/errors`. It sends a browser envelope on to GlitchTip, so the browser needs no direct
 * access to it. Only envelopes for our own project pass (header DSN equals `dsn`). The DSN is public in the
 * page, so the route is also rate limited per IP and has a body limit.
 * @param dsn - The server DSN (valid, see getSentryDsn).
 * @param options - Fetch, rate and timeout overrides.
 */
export const createErrorTunnel = (
  dsn: string,
  {
    fetchImpl = fetch,
    ratePerMinute = ERROR_TUNNEL_RATE_PER_MINUTE,
    timeoutMs = ERROR_TUNNEL_TIMEOUT_MS,
  }: ErrorTunnelOptions = {},
): Router => {
  const router = Router();
  const upstream = envelopeUrl(dsn);
  const limiter = rateLimit({
    windowMs: MINUTE_MS,
    limit: ratePerMinute,
    standardHeaders: false,
    legacyHeaders: false,
    message: { error: 'Too many requests' },
    // Behind a reverse proxy `req.ip` is the proxy, so the limit is shared. Acceptable for a few users,
    // and a client-sent X-Forwarded-For must not choose its own bucket.
    validate: { xForwardedForHeader: false },
  });
  // The SDK sends text/plain; `type: () => true` takes any content type, so express.json never sees it.
  const rawBody = express.raw({ type: () => true, limit: ERROR_TUNNEL_LIMIT_BYTES });
  /** Checks the envelope header, then sends the envelope on and copies the status of GlitchTip's answer. */
  router.post(ERROR_TUNNEL_PATH, limiter, rawBody, (req, res) => {
    const body: unknown = req.body;

    if (!Buffer.isBuffer(body) || envelopeDsn(body) !== dsn) {
      res.status(HTTP_BAD_REQUEST).json({ error: 'Invalid envelope' });

      return;
    }

    fetchImpl(upstream, {
      method: 'POST',
      // A copy, because the DOM `BodyInit` (the e2e tsconfig type-checks this file with the DOM lib) takes no Buffer
      body: new Uint8Array(body),
      headers: { 'Content-Type': 'application/x-sentry-envelope' },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    })
      .then((response) => {
        // Free the connection: the answer body is not needed
        response.body?.cancel().catch(() => undefined);
        copyBackoffHeaders(response, res);
        res.status(response.status).end();
      })
      .catch((error: unknown) => {
        // A log line, not captureError: a failing tunnel would report itself through the tunnel.
        console.warn('[ErrorTunnel] forward failed:', error);
        const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
        res.status(timedOut ? HTTP_GATEWAY_TIMEOUT : HTTP_BAD_GATEWAY).end();
      });
  });

  return router;
};
