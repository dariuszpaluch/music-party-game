import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';

import { ERROR_TUNNEL_PATH, parseDsn } from './errorTracking';

export const ERROR_TUNNEL_LIMIT_BYTES = 200 * 1024;
export const ERROR_TUNNEL_RATE_PER_MINUTE = 30;
export const ERROR_TUNNEL_TIMEOUT_MS = 5000;
const NEWLINE = 0x0a;
const MINUTE_MS = 60_000;
const HTTP_BAD_REQUEST = 400;
const HTTP_BAD_GATEWAY = 502;
const HTTP_GATEWAY_TIMEOUT = 504;
const BACKOFF_HEADERS = ['retry-after', 'x-sentry-rate-limits'];

type Fetch = typeof fetch;

export type ErrorTunnelOptions = {
  fetchImpl?: Fetch;
  ratePerMinute?: number;
  timeoutMs?: number;
};

/** Keeps a path prefix: `http://key@host:3000/prefix/1` -> `http://host:3000/prefix/api/1/envelope/`. Throws on an invalid DSN. */
export const envelopeUrl = (dsn: string): string => {
  const parsed = parseDsn(dsn);

  if (!parsed) {
    throw new Error('Invalid DSN');
  }

  const { protocol, host, port, pathPrefix, projectId } = parsed;

  return `${protocol}://${host}${port ? `:${port}` : ''}${pathPrefix}/api/${projectId}/envelope/`;
};

/** Reads the DSN from the header (first line) of a raw envelope. Returns undefined when the header is missing or not JSON. */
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

const copyBackoffHeaders = (from: Response, to: express.Response): void => {
  for (const name of BACKOFF_HEADERS) {
    const value = from.headers.get(name);

    if (value) {
      to.setHeader(name, value);
    }
  }
};

/** `POST /api/errors`: sends a browser envelope on to GlitchTip. Only envelopes whose header DSN equals `dsn` pass. */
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
    validate: { xForwardedForHeader: false },
  });
  const rawBody = express.raw({ type: () => true, limit: ERROR_TUNNEL_LIMIT_BYTES });
  router.post(ERROR_TUNNEL_PATH, limiter, rawBody, (req, res) => {
    const body: unknown = req.body;

    if (!Buffer.isBuffer(body) || envelopeDsn(body) !== dsn) {
      res.status(HTTP_BAD_REQUEST).json({ error: 'Invalid envelope' });

      return;
    }

    fetchImpl(upstream, {
      method: 'POST',
      body: new Uint8Array(body),
      headers: { 'Content-Type': 'application/x-sentry-envelope' },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    })
      .then((response) => {
        response.body?.cancel().catch(() => undefined);
        copyBackoffHeaders(response, res);
        res.status(response.status).end();
      })
      .catch((error: unknown) => {
        console.warn('[ErrorTunnel] forward failed:', error);
        const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
        res.status(timedOut ? HTTP_GATEWAY_TIMEOUT : HTTP_BAD_GATEWAY).end();
      });
  });

  return router;
};
