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

type HandleHostAction = (req: Request, res: Response, sender: HostActionSender) => Promise<void>;

/**
 * The host actions that the Phone host may also send. `add` mounts one action on `host` (behind the host key, as
 * `/api/host<path>`) and on `phoneHost` (`/api/player/phone-host<path>`, with the Player key of the current Phone
 * host). The phone route checks the key before it reads the body, so any other key gets `not-phone-host`.
 */
export const createHostActionRoutes = (game: GameDocument) => {
  const host = express.Router();
  const phoneHost = express.Router();

  const add = (method: 'post' | 'delete', path: string, handle: HandleHostAction): void => {
    host[method](path, (req, res) => handle(req, res, { by: 'tv', guard: (change) => change }));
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

  return { host, phoneHost, add };
};

export type HostActionRoutes = ReturnType<typeof createHostActionRoutes>;
