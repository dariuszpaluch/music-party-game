import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { AddressInfo } from 'node:net';

import { isAllowedHost, isSameOrigin, requestGuards } from './requestGuards';

describe('isAllowedHost', () => {
  it.each([
    'localhost',
    'localhost:3000',
    '127.0.0.1:3108',
    '192.168.1.10:3000',
    '[::1]:3000',
    '[fe80::1]',
    '10.0.0.5',
  ])('allows %s', (host) => expect(isAllowedHost(host)).toBe(true));

  it.each([
    undefined,
    '',
    'evil.example.com',
    'evil.example.com:3000',
    'localhost.evil.com',
    '127.0.0.1@evil.com',
    '1.2.3',
  ])('refuses %s', (host) => expect(isAllowedHost(host)).toBe(false));

  it('allows the host of the public URL with any port, and no other name', () => {
    const publicUrl = 'https://party.example.com/';
    expect(isAllowedHost('party.example.com', publicUrl)).toBe(true);
    expect(isAllowedHost('Party.Example.com:8443', publicUrl)).toBe(true);
    expect(isAllowedHost('other.example.com', publicUrl)).toBe(false);
  });

  it('allows the host of the login URL as well', () => {
    const urls = ['http://192.168.0.5:3007', 'https://login.example.com'];
    expect(isAllowedHost('login.example.com', ...urls)).toBe(true);
    expect(isAllowedHost('other.example.com', ...urls)).toBe(false);
  });
});

describe('isSameOrigin', () => {
  it('accepts the origin whose host is the Host header', () => {
    expect(isSameOrigin('http://192.168.0.5:3000', '192.168.0.5:3000')).toBe(true);
    expect(isSameOrigin('https://party.example.com', 'party.example.com')).toBe(true);
  });

  it('accepts the origin of the public URL when a proxy rewrites Host', () => {
    expect(isSameOrigin('https://party.example.com', 'app:3000', 'https://party.example.com')).toBe(true);
  });

  it.each(['http://evil.example.com', 'null', 'not a url', 'http://192.168.0.5:3001'])('refuses %s', (origin) =>
    expect(isSameOrigin(origin, '192.168.0.5:3000')).toBe(false),
  );
});

describe('requestGuards', () => {
  type Result = { status?: number; body?: unknown; passed: boolean };

  const run = (
    request: {
      method?: string;
      path?: string;
      host?: string;
      origin?: string;
      type?: string;
    },
    publicUrl?: string,
    loginUrl?: string,
  ): Result => {
    const result: Result = { passed: false };
    const req = {
      method: request.method ?? 'GET',
      path: request.path ?? '/api/x',
      get: (name: string) => ({ host: request.host, origin: request.origin })[name.toLowerCase()],
      is: (type: string) => (request.type === type ? type : false),
    } as unknown as Request;
    const res = {
      status: (code: number) => {
        result.status = code;

        return res;
      },
      json: (body: unknown) => {
        result.body = body;
      },
    } as unknown as Response;

    const next: NextFunction = () => {
      result.passed = true;
    };

    for (const guard of requestGuards({ publicUrl, loginUrl })) {
      if (result.status) {
        break;
      }

      result.passed = false;
      guard(req, res, next);

      if (!result.passed) {
        break;
      }
    }

    return result;
  };

  const ok = { host: '192.168.0.5:3000' };

  it('refuses a Host that is not allowed (DNS rebinding) with 403', () => {
    expect(run({ host: 'evil.example.com' })).toMatchObject({
      status: 403,
      passed: false,
    });
  });

  it('refuses a foreign Origin with 403 and lets a request with no Origin through', () => {
    expect(run({ ...ok, origin: 'http://evil.example.com' })).toMatchObject({
      status: 403,
      passed: false,
    });
    expect(run(ok).passed).toBe(true);
    expect(run({ ...ok, origin: 'http://192.168.0.5:3000' }).passed).toBe(true);
  });

  it('accepts the host and the origin of the login URL', () => {
    const request = { host: 'login.example.com', origin: 'https://login.example.com' };
    expect(run(request, 'http://192.168.0.5:3007').status).toBe(403);
    expect(run(request, 'http://192.168.0.5:3007', 'https://login.example.com').passed).toBe(true);
  });

  it('wants application/json on a POST (415), not on a GET', () => {
    expect(run({ ...ok, method: 'POST', type: 'text/plain' })).toMatchObject({
      status: 415,
      passed: false,
    });
    expect(run({ ...ok, method: 'POST', type: 'application/json' }).passed).toBe(true);
    expect(run({ ...ok, method: 'GET' }).passed).toBe(true);
  });

  it('does not ask the error tunnel for JSON: the browser SDK sends its own type', () => {
    expect(run({ ...ok, method: 'POST', path: '/api/errors' }).passed).toBe(true);
  });
});

describe('requestGuards over HTTP', () => {
  it('lets a POST without a body through when it declares JSON', async () => {
    const app = express();
    app.use(requestGuards({}));
    app.post('/api/stop', (_req, res) => void res.json({ ok: true }));
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;
    const post = (headers?: Record<string, string>) =>
      fetch(`http://127.0.0.1:${port}/api/stop`, { method: 'POST', headers }).then((res) => res.status);

    try {
      expect(await post({ 'Content-Type': 'application/json' })).toBe(200);
      expect(await post()).toBe(415);
    } finally {
      server.close();
    }
  });
});
