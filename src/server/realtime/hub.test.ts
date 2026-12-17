import type { Request, Response } from 'express';

import { newGame } from '../game/state';
import { createHub } from './hub';

const fakeStream = () => {
  const sent: {
    status?: number;
    body?: unknown;
    written: string[];
    closed: () => void;
  } = {
    written: [],
    closed: () => undefined,
  };
  const req = {
    on: (_event: string, handler: () => void) => (sent.closed = handler),
  } as unknown as Request;
  const res = {
    writeHead: () => res,
    write: (chunk: string) => sent.written.push(chunk),
    end: () => undefined,
    status: (code: number) => {
      sent.status = code;

      return res;
    },
    json: (body: unknown) => {
      sent.body = body;
    },
  } as unknown as Response;

  return { req, res, sent };
};

describe('hub', () => {
  it('refuses a stream over the cap with 503 busy, and takes one again when a stream has closed', () => {
    const hub = createHub(
      () => 0,
      () => undefined,
      1,
    );
    const first = fakeStream();
    const second = fakeStream();

    hub.open(first.req, first.res, { kind: 'host' }, newGame());
    hub.open(second.req, second.res, { kind: 'host' }, newGame());

    expect(first.sent.status).toBeUndefined();
    expect(second.sent).toMatchObject({
      status: 503,
      body: { error: 'busy' },
      written: [],
    });

    first.sent.closed();
    const third = fakeStream();
    hub.open(third.req, third.res, { kind: 'host' }, newGame());
    expect(third.sent.status).toBeUndefined();
    expect(third.sent.written.length).toBeGreaterThan(0);
    third.sent.closed();
  });
});
