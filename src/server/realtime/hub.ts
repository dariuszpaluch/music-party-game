import type { Request, Response } from 'express';

import { VIEW_EVENT } from '../../shared/game';
import type { Log } from '../game/gameLog';
import type { GameState } from '../game/state';
import { hostView, playerView } from '../game/views';
import { MAX_OPEN_STREAMS } from '../security/limits';

export type Viewer = { kind: 'host' } | { kind: 'player'; playerId: string };
export type Hub = {
  open: (req: Request, res: Response, viewer: Viewer, state: GameState) => void;
  publish: (state: GameState) => void;
};

/** A comment line keeps the connection open through proxies and lets the browser notice a dead one. */
const HEARTBEAT_MS = 25_000;
/** How long the browser waits before it reconnects a dropped stream. */
const RETRY_MS = 2_000;
const HTTP_UNAVAILABLE = 503;

/** The view is undefined when the player has left the game. */
const viewOf = (state: GameState, viewer: Viewer, nowMs: number) =>
  viewer.kind === 'host' ? hostView(state, nowMs) : playerView(state, viewer.playerId, nowMs);

/** `now` is in ms: the steal countdown in the views uses it. */
export const createHub = (
  now: () => number = Date.now,
  log: Log = () => undefined,
  maxStreams: number = MAX_OPEN_STREAMS,
): Hub => {
  const clients = new Map<Response, Viewer>();

  /** Ends the stream when the viewer has no seat any more. */
  const send = (res: Response, viewer: Viewer, state: GameState): void => {
    const view = viewOf(state, viewer, now());

    if (!view) {
      clients.delete(res);

      return void res.end();
    }

    res.write(`event: ${VIEW_EVENT}\ndata: ${JSON.stringify(view)}\n\n`);
  };

  return {
    open: (req, res, viewer, state) => {
      if (clients.size >= maxStreams) {
        log(`stream refused: ${clients.size} are open`);

        return void res.status(HTTP_UNAVAILABLE).json({ error: 'busy' });
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        // no-transform: the core gzip middleware skips the stream, so each event leaves at once
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`retry: ${RETRY_MS}\n\n`);
      clients.set(res, viewer);
      send(res, viewer, state);
      const screen =
        viewer.kind === 'host'
          ? 'host screen'
          : `phone of ${state.players.find(({ id }) => id === viewer.playerId)?.name ?? 'a removed player'}`;
      log(`${screen} connected (${clients.size} open)`);
      const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
      req.on('close', () => {
        clearInterval(heartbeat);
        clients.delete(res);
        log(`${screen} left (${clients.size} open)`);
      });
    },
    publish: (state) => clients.forEach((viewer, res) => send(res, viewer, state)),
  };
};
