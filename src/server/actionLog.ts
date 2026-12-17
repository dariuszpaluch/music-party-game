import type { RequestHandler } from 'express';

import type { Log } from './game/gameLog';

/** Body keys that never go into the log: the seat token, the host key and the Spotify login code. */
const SECRET_KEY = /token|secret|password|^(code|key)$/i;
const redact = (key: string, value: unknown): unknown => (SECRET_KEY.test(key) ? undefined : value);

/** A song edit is prefilled with Spotify's title, artist and year: only its keys go into the log. */
const SONG_EDIT = /^host\/songs\//;

export type ActionEntry = {
  /** The player's name, `host`, or `guest` (a phone without a seat, e.g. the join). */
  who: string;
  method: string;
  /** The path without `/api`, e.g. `player/pick`. */
  action: string;
  body: unknown;
  status: number;
  error?: string;
  ms: number;
};

/** One action as a terminal line: `Ola POST player/pick {"gap":2} -> 204 3ms`, `... -> 400 time-over 2ms`. */
export const actionLine = ({ who, method, action, body, status, error, ms }: ActionEntry): string => {
  const logged = SONG_EDIT.test(action) && body && typeof body === 'object' ? { keys: Object.keys(body) } : body;
  const payload = JSON.stringify(logged ?? {}, redact);
  const shown = payload === '{}' || payload === undefined ? '' : ` ${payload}`;

  return `${who} ${method} ${action}${shown} -> ${status}${error ? ` ${error}` : ''} ${ms}ms`;
};

const errorOf = (body: unknown): string | undefined =>
  typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
    ? body.error
    : undefined;

/** Logs the path only, never the query: queries carry seat tokens and the Spotify login code. */
export const requestLog =
  (log: Log, whoOf: (token: string | undefined) => Promise<string | undefined>): RequestHandler =>
  (req, res, next) => {
    const started = Date.now();
    const action = `${req.baseUrl}${req.path}`.replace(/^\/api\//, '');

    // The hub logs the streams
    if (req.path.endsWith('/events')) {
      return next();
    }

    let error: string | undefined;
    const send = res.json.bind(res);
    // oxlint-disable-next-line no-param-reassign -- Express offers no hook for the JSON body: the only way to read it is to wrap `res.json`
    res.json = ((body: unknown) => {
      error = errorOf(body);

      return send(body);
    }) as typeof res.json;
    res.on('close', () => {
      const ms = Date.now() - started;

      if (req.method === 'GET') {
        return log(`${req.method} ${req.baseUrl}${req.path} ${res.statusCode} ${ms}ms`);
      }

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
