import type { RequestHandler } from 'express';

import type { Log } from './game/gameLog';
import { playerKeyOf } from './player/playerRoutes';

const SECRET_KEY = /token|secret|password|playerKey|^(code|key)$/i;
const redact = (key: string, value: unknown): unknown => (SECRET_KEY.test(key) ? undefined : value);

const SONG_EDIT = /^host\/songs\//;

export type ActionEntry = {
  /** The player's name, `host`, or `guest` (a phone without a Player key, e.g. the join). */
  who: string;
  method: string;
  /** The path without `/api`, e.g. `player/confirm`. */
  action: string;
  body: unknown;
  status: number;
  error?: string;
  ms: number;
};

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

/** Logs the path only, never the query: queries carry the Spotify login code. */
export const requestLog =
  (log: Log, whoOf: (playerKey: string | undefined) => Promise<string | undefined>): RequestHandler =>
  (req, res, next) => {
    const started = Date.now();
    const action = `${req.baseUrl}${req.path}`.replace(/^\/api\//, '');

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

      const playerKey = playerKeyOf(req);
      void (action.startsWith('host/') ? Promise.resolve('host') : whoOf(playerKey))
        .then((name) => name ?? (playerKey ? 'unknown-player' : 'guest'))
        .catch(() => 'unknown-player')
        .then((who) =>
          log(actionLine({ who, method: req.method, action, body: req.body, status: res.statusCode, error, ms })),
        );
    });
    next();
  };
