import express from 'express';
import type { Server } from 'http';
import os from 'os';

import { createErrorTunnel, envelopeUrl, ERROR_TUNNEL_LIMIT_BYTES } from './errorTunnel';
import { createAppServer } from './server';

const DSN = 'http://key@glitchtip:3000/7';
const UPSTREAM = 'http://glitchtip:3000/api/7/envelope/';

/**
 * A Sentry envelope: header line with the DSN, then one event item.
 * @param dsn - DSN for the header.
 * @param padTo - Pad the body to exactly this many bytes.
 */
const envelope = (dsn: string, padTo = 0): string => {
  const text = `${JSON.stringify({ event_id: 'e1', dsn })}\n{"type":"event"}\n{"message":"boom"}`;

  return padTo ? text + 'x'.repeat(padTo - Buffer.byteLength(text)) : text;
};

describe('envelopeUrl', () => {
  it('builds the endpoint from the DSN', () => {
    expect(envelopeUrl(DSN)).toBe(UPSTREAM);
  });

  it('keeps a path prefix of the DSN', () => {
    expect(envelopeUrl('https://key@example.com:8443/prefix/sub/12')).toBe(
      'https://example.com:8443/prefix/sub/api/12/envelope/',
    );
  });
});

describe('error tunnel', () => {
  const servers: Server[] = [];
  const fetchImpl = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();

  /**
   * Starts an app server on a random port and remembers it for cleanup.
   * @param app - Express app.
   * @returns its base URL.
   */
  const listen = async (app: express.Express): Promise<string> => {
    const server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    servers.push(server);

    return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  };

  /**
   * Starts the shared app server, with or without a DSN.
   * @param sentryDsn - DSN, or undefined for "off".
   */
  const start = (sentryDsn?: string): Promise<string> =>
    listen(createAppServer({ name: 't', rootDir: os.tmpdir(), manifest: {}, sentryDsn, fetchImpl }));
  /**
   * POSTs to the tunnel.
   * @param url - Server base URL.
   * @param body - Request body.
   * @param contentType - Content type header.
   */
  const post = (url: string, body: string, contentType = 'text/plain;charset=UTF-8') =>
    fetch(`${url}/api/errors`, { method: 'POST', body, headers: { 'Content-Type': contentType } });

  beforeEach(() => fetchImpl.mockResolvedValue(new Response('{}', { status: 200 })));
  afterEach(async () => {
    jest.restoreAllMocks();
    await Promise.all(servers.splice(0).map((s) => new Promise((resolve) => s.close(resolve))));
  });

  it('forwards an envelope of our own DSN to GlitchTip, with a timeout and no redirects', async () => {
    const url = await start(DSN);
    const body = envelope(DSN);
    expect((await post(url, body)).status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [target, init] = fetchImpl.mock.calls[0];
    expect(target).toBe(UPSTREAM);
    expect(Buffer.from(init?.body as Buffer).toString('utf8')).toBe(body);
    expect(init?.redirect).toBe('error');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('takes an envelope sent as JSON content type too', async () => {
    const url = await start(DSN);
    expect((await post(url, envelope(DSN), 'application/json')).status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('passes a 4xx and a 5xx of GlitchTip on', async () => {
    const url = await start(DSN);
    fetchImpl.mockResolvedValueOnce(new Response('no', { status: 403 }));
    expect((await post(url, envelope(DSN))).status).toBe(403);
    fetchImpl.mockResolvedValueOnce(new Response('down', { status: 503 }));
    expect((await post(url, envelope(DSN))).status).toBe(503);
  });

  it('passes the back-off headers of GlitchTip on and no other header', async () => {
    const url = await start(DSN);
    fetchImpl.mockResolvedValueOnce(
      new Response('{}', {
        status: 429,
        headers: { 'Retry-After': '30', 'X-Sentry-Rate-Limits': '30:error:key', 'Set-Cookie': 'sid=1' },
      }),
    );
    const res = await post(url, envelope(DSN));
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('30');
    expect(res.headers.get('x-sentry-rate-limits')).toBe('30:error:key');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('sends no back-off headers when GlitchTip sent none', async () => {
    const url = await start(DSN);
    const res = await post(url, envelope(DSN));
    expect(res.headers.get('retry-after')).toBeNull();
    expect(res.headers.get('x-sentry-rate-limits')).toBeNull();
  });

  it('rejects a foreign DSN, a missing DSN, a broken header and an empty body', async () => {
    const url = await start(DSN);
    expect((await post(url, envelope('http://key@evil.example/1'))).status).toBe(400);
    expect((await post(url, '{"event_id":"e1"}\n{}')).status).toBe(400);
    expect((await post(url, 'not json')).status).toBe(400);
    expect((await post(url, '')).status).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('takes a body of exactly 200 kB and rejects one byte more', async () => {
    const url = await start(DSN);
    expect((await post(url, envelope(DSN, ERROR_TUNNEL_LIMIT_BYTES))).status).toBe(200);
    expect((await post(url, envelope(DSN, ERROR_TUNNEL_LIMIT_BYTES + 1))).status).toBe(413);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('answers 404 to other methods', async () => {
    const url = await start(DSN);
    expect((await fetch(`${url}/api/errors`)).status).toBe(404);
    expect((await fetch(`${url}/api/errors`, { method: 'PUT', body: envelope(DSN) })).status).toBe(404);
  });

  it('answers 502 when GlitchTip is not reachable', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    fetchImpl.mockRejectedValue(new Error('ECONNREFUSED'));
    const url = await start(DSN);
    expect((await post(url, envelope(DSN))).status).toBe(502);
  });

  it('answers 504 and does not crash when GlitchTip is too slow', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    fetchImpl.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    const app = express();
    app.use(createErrorTunnel(DSN, { fetchImpl, timeoutMs: 20 }));
    const url = await listen(app);
    expect((await post(url, envelope(DSN))).status).toBe(504);
    fetchImpl.mockResolvedValue(new Response('{}', { status: 200 }));
    expect((await post(url, envelope(DSN))).status).toBe(200);
  });

  it('limits the requests per IP', async () => {
    const app = express();
    app.use(createErrorTunnel(DSN, { fetchImpl, ratePerMinute: 2 }));
    const url = await listen(app);
    expect((await post(url, envelope(DSN))).status).toBe(200);
    expect((await post(url, envelope(DSN))).status).toBe(200);
    expect((await post(url, envelope(DSN))).status).toBe(429);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('keeps the JSON routes of the app working', async () => {
    const app = createAppServer({ name: 't', rootDir: os.tmpdir(), manifest: {}, sentryDsn: DSN, fetchImpl });
    app.post('/api/words', (req, res) => res.json({ got: req.body }));
    const url = await listen(app);
    const res = await fetch(`${url}/api/words`, {
      method: 'POST',
      body: JSON.stringify({ en: 'cat' }),
      headers: { 'Content-Type': 'application/json' },
    });
    expect(await res.json()).toEqual({ got: { en: 'cat' } });
  });

  it('has no route without a DSN, and no route with a malformed one', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    for (const dsn of [undefined, 'not a dsn']) {
      const url = await start(dsn);
      expect((await post(url, envelope(DSN))).status).toBe(404);
      expect((await fetch(`${url}/vendor/sentry.js`)).status).toBe(404);
    }

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('serves the browser SDK and its start script only with a DSN', async () => {
    const url = await start(DSN);
    const sdk = await fetch(`${url}/vendor/sentry.js`);
    expect(sdk.status).toBe(200);
    expect(sdk.headers.get('content-type')).toContain('javascript');
    expect(await sdk.text()).toContain('@sentry/browser');
    expect((await fetch(`${url}/vendor/sentry-init.js`)).status).toBe(200);
  });
});
