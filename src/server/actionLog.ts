// One log line per action request (a POST, PUT or DELETE of the API): who did it, what, with what, and the answer.
// With it an agent can replay what the host and the players clicked.
import type { RequestHandler } from 'express';

import type { Log } from './game/gameLog';

/** Body keys that never go into the log: the seat token and the Spotify login code. */
const SECRET_KEY = /token|secret|password|^code$/i;
/** Reads a JSON value without the secret keys, at any depth. */
const redact = (key: string, value: unknown): unknown => (SECRET_KEY.test(key) ? undefined : value);

/** What one action line needs. */
export type ActionEntry = {
  /** The player's name, `host`, or `guest` (a phone without a seat, e.g. the join). */
  who: string;
  method: string;
  /** The path without `/api`, e.g. `player/pick`. */
  action: string;
  body: unknown;
  status: number;
  /** The refusal code (`time-over`), when the answer has one. */
  error?: string;
  ms: number;
};

/**
 * One action as a terminal line: `Ola POST player/pick {"gap":2} -> 204 3ms`, `... -> 400 time-over 2ms`.
 * @param entry - The request and its answer.
 * @returns the line; secret body keys are left out.
 */
export const actionLine = ({ who, method, action, body, status, error, ms }: ActionEntry): string => {
  const payload = JSON.stringify(body ?? {}, redact);
  const shown = payload === '{}' || payload === undefined ? '' : ` ${payload}`;
  return `${who} ${method} ${action}${shown} -> ${status}${error ? ` ${error}` : ''} ${ms}ms`;
};

/**
 * The error code of a JSON answer body, as `jsonErrorHandler` sends it.
 * @param body - The answer body.
 */
const errorOf = (body: unknown): string | undefined =>
  typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
    ? body.error
    : undefined;

/**
 * Logs every request of the API router in one line. A read (GET) gets `GET /api/... 200 3ms`; an action gets an
 * `actionLine` with who made it. The path only, never the query: queries carry seat tokens and the Spotify login code.
 * @param log - Where the lines go.
 * @param whoOf - The name of the player of a seat token, or undefined for an unknown one.
 * @returns the middleware; mount it on the API router before the routes.
 */
export const requestLog =
  (log: Log, whoOf: (token: string | undefined) => Promise<string | undefined>): RequestHandler =>
  (req, res, next) => {
    const started = Date.now();
    const action = `${req.baseUrl}${req.path}`.replace(/^\/api\//, '');
    // The hub logs the streams
    if (req.path.endsWith('/events')) return next();
    let error: string | undefined;
    const send = res.json.bind(res);
    res.json = ((body: unknown) => {
      error = errorOf(body);
      return send(body);
    }) as typeof res.json;
    res.on('close', () => {
      const ms = Date.now() - started;
      if (req.method === 'GET') return log(`${req.method} ${req.baseUrl}${req.path} ${res.statusCode} ${ms}ms`);
      const token = req.get('X-Player-Token');
      // The player's name is read after the answer: a join has no seat before it
      void (action.startsWith('host/') ? Promise.resolve('host') : whoOf(token))
        .then((name) => name ?? (token ? 'unknown-seat' : 'guest'))
        .catch(() => 'unknown-seat')
        .then((who) =>
          log(actionLine({ who, method: req.method, action, body: req.body, status: res.statusCode, error, ms })),
        );
    });
    next();
  };
