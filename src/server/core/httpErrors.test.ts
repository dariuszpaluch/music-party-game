import express from 'express';
import type { Server } from 'http';
import path from 'path';
import { z } from 'zod';

import { captureError } from './errorTracking';
import {
  clientErrorStatus,
  DATA_TOO_LARGE_MESSAGE,
  formatZodError,
  HttpError,
  jsonErrorHandler,
  parseWith,
  reportServerErrors,
} from './httpErrors';
import { KvValueTooLargeError } from './kv/errors';

jest.mock('./errorTracking', () => ({ ...jest.requireActual('./errorTracking'), captureError: jest.fn() }));

describe('clientErrorStatus', () => {
  it('reads status or statusCode in 400-499 and nothing else', () => {
    expect(clientErrorStatus({ status: 404 })).toBe(404);
    expect(clientErrorStatus({ statusCode: 413 })).toBe(413);
    expect(clientErrorStatus({ status: 500 })).toBeUndefined();
    expect(clientErrorStatus({ status: '404' })).toBeUndefined();
    expect(clientErrorStatus(new Error('x'))).toBeUndefined();
    expect(clientErrorStatus(null)).toBeUndefined();
    expect(clientErrorStatus('404')).toBeUndefined();
  });
});

describe('reportServerErrors', () => {
  let server: Server;
  let url: string;
  const crash = new Error('boom');

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.get('/crash', async () => {
      throw crash;
    });
    app.get('/teapot', () => {
      throw Object.assign(new Error('short and stout'), { status: 418 });
    });
    app.post('/json', (_req, res) => res.end());
    app.use(reportServerErrors);
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('reports an error from an async route and keeps the 500 answer', async () => {
    expect((await fetch(`${url}/crash`)).status).toBe(500);
    expect(captureError).toHaveBeenCalledTimes(1);
    expect(captureError).toHaveBeenCalledWith(crash);
  });

  it('does not report a client error and keeps its status', async () => {
    expect((await fetch(`${url}/teapot`)).status).toBe(418);
    expect(captureError).not.toHaveBeenCalled();
  });

  it('does not report a malformed body', async () => {
    const res = await fetch(`${url}/json`, {
      method: 'POST',
      body: '{',
      headers: { 'Content-Type': 'application/json' },
    });
    expect(res.status).toBe(400);
    expect(captureError).not.toHaveBeenCalled();
  });
});

describe('formatZodError and parseWith', () => {
  const schema = z.object({ until: z.string(), days: z.object({ off: z.number() }) });

  it('joins path and message, using "body" for the root', () => {
    const nested = schema.safeParse({ until: 1, days: { off: 'x' } });
    const root = schema.safeParse(null);
    if (nested.success || root.success) throw new Error('expected failures');
    const text = formatZodError(nested.error);
    expect(text).toContain('until: ');
    expect(text).toContain('days.off: ');
    expect(formatZodError(root.error)).toMatch(/^body: /);
  });

  it('returns the parsed value or throws HttpError 400', () => {
    expect(parseWith(schema, { until: 'a', days: { off: 1 } })).toEqual({ until: 'a', days: { off: 1 } });
    expect(() => parseWith(schema, {})).toThrow(HttpError);
    try {
      parseWith(schema, {});
    } catch (error) {
      expect(error).toMatchObject({ status: 400, message: expect.stringContaining('until: ') });
    }
  });
});

describe('jsonErrorHandler', () => {
  let server: Server;
  let url: string;
  const crash = new Error('secret internals');

  beforeAll(async () => {
    const app = express();
    app.use(express.json({ limit: '1kb' }));
    app.get('/crash', () => {
      throw crash;
    });
    app.get('/bad', () => {
      throw new HttpError(400, 'Nope');
    });
    app.get('/missing-file', (_req, res, next) => {
      res.sendFile(path.join(__dirname, 'no-such-file.txt'), next);
    });
    app.get('/teapot', () => {
      throw Object.assign(new Error('short and stout'), { statusCode: 418 });
    });
    app.get('/fake-status', () => {
      throw Object.assign(new Error('not a client error'), { status: 302 });
    });
    app.get('/too-large', () => {
      throw new KvValueTooLargeError('words:x', 5_000_000);
    });
    app.post('/json', (_req, res) => res.end());
    app.use(jsonErrorHandler);
    server = await new Promise<Server>((resolve) => {
      const listening = app.listen(0, () => resolve(listening));
    });
    url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));
  afterEach(() => jest.restoreAllMocks());

  const postJson = (body: string) =>
    fetch(`${url}/json`, { method: 'POST', body, headers: { 'Content-Type': 'application/json' } });

  it('reports an unexpected error and answers 500 without the stack or the message', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await fetch(`${url}/crash`);
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: 'Internal server error' });
    expect(text).not.toContain('secret');
    expect(captureError).toHaveBeenCalledTimes(1);
    expect(captureError).toHaveBeenCalledWith(crash);
  });

  it('answers HttpError with its status and message and does not report it', async () => {
    const res = await fetch(`${url}/bad`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Nope' });
    expect(captureError).not.toHaveBeenCalled();
  });

  it('answers 404 and does not report it when res.sendFile finds no file', async () => {
    const res = await fetch(`${url}/missing-file`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not Found' });
    expect(captureError).not.toHaveBeenCalled();
  });

  it('keeps the status of another client error and does not report it', async () => {
    const res = await fetch(`${url}/teapot`);
    expect(res.status).toBe(418);
    expect(await res.json()).toEqual({ error: "I'm a Teapot" });
    expect(captureError).not.toHaveBeenCalled();
  });

  it('treats a status outside 400-499 as an unexpected error', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await fetch(`${url}/fake-status`)).status).toBe(500);
    expect(captureError).toHaveBeenCalledTimes(1);
  });

  it('answers 413 with a Polish message and reports a kv value over its size limit', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await fetch(`${url}/too-large`);
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: DATA_TOO_LARGE_MESSAGE });
    expect(captureError).toHaveBeenCalledTimes(1);
  });

  it('answers 400 for a malformed body and 413 for a too large one, without reporting', async () => {
    const malformed = await postJson('{');
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toEqual({ error: 'Invalid JSON' });
    const large = await postJson(JSON.stringify({ pad: 'x'.repeat(2000) }));
    expect(large.status).toBe(413);
    expect(await large.json()).toEqual({ error: DATA_TOO_LARGE_MESSAGE });
    expect(captureError).not.toHaveBeenCalled();
  });
});
