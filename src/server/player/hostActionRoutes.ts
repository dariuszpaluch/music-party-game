import express, { type Request, type Response } from 'express';

import type { GameDocument } from '../game/gameStore';
import type { GameState } from '../game/state';
import { playerKeyOf, requirePhoneHost } from './playerRoutes';

type Change = (state: GameState) => GameState;

/** `guard` wraps every change of the action: on the phone it checks the Phone host again inside the change. */
export type HostActionSender = {
  by: 'tv' | 'phone-host';
  guard: (change: Change) => Change;
};

type HostActionMethod = 'post' | 'delete';
type HandleHostAction = (req: Request, res: Response, sender: HostActionSender) => Promise<void>;

/**
 * `addForTv` mounts one action on `host` (behind the host key, as `/api/host<path>`). `add` is for an action that the
 * Phone host may also send: it mounts it on `phoneHost` too (`/api/player/phone-host<path>`, with the Player key of the
 * current Phone host). The phone route checks the key before it reads the body, so any other key gets `not-phone-host`.
 */
export const createHostActionRoutes = (game: GameDocument) => {
  const host = express.Router();
  const phoneHost = express.Router();

  const addForTv = (method: HostActionMethod, path: string, handle: HandleHostAction): void => {
    host[method](path, (req, res) => handle(req, res, { by: 'tv', guard: (change) => change }));
  };

  const add = (method: HostActionMethod, path: string, handle: HandleHostAction): void => {
    addForTv(method, path, handle);
    phoneHost[method](path, async (req, res) => {
      const playerKey = playerKeyOf(req);
      requirePhoneHost(await game.get(), playerKey);
      await handle(req, res, {
        by: 'phone-host',
        guard: (change) => (state) => {
          requirePhoneHost(state, playerKey);

          return change(state);
        },
      });
    });
  };

  return { host, phoneHost, add, addForTv };
};

export type HostActionRoutes = ReturnType<typeof createHostActionRoutes>;
