import express, { type Request, type RequestHandler, type Response, type Router } from 'express';

import { HOST_ACTIONS, type HostActionName, type HostActionRow, type HostSender } from '../../shared/hostActions';
import type { GameDocument } from '../game/gameStore';
import type { GameState } from '../game/state';
import { playerKeyOf, requirePhoneHost } from './playerKey';

type Change = (state: GameState) => GameState;

/**
 * `guard` wraps every change of the game: on the phone it checks the Phone host again inside the change. `checkSender`
 * does the same for other saved data: run it inside the change. It throws when the player is not the Phone host any more.
 */
export type HostActionRequest = {
  by: HostSender;
  guard: (change: Change) => Change;
  checkSender: () => Promise<void>;
};

type HandleHostAction = (req: Request, res: Response, request: HostActionRequest) => Promise<void>;

/**
 * `add` mounts one action of `HOST_ACTIONS` for each of its senders: on `routers.tv` (the app puts it behind the host
 * key), and on `routers.phoneHost`, where only the Player key of the current Phone host opens it. The phone route checks
 * the key before it reads the body, so any other key gets `not-phone-host`.
 */
export const createHostActionRoutes = (game: GameDocument) => {
  const routers = { tv: express.Router(), phoneHost: express.Router() } satisfies Record<HostSender, Router>;

  const handlerFor: Record<HostSender, (handle: HandleHostAction) => RequestHandler> = {
    tv: (handle) => (req, res) =>
      handle(req, res, { by: 'tv', guard: (change) => change, checkSender: async () => undefined }),
    phoneHost: (handle) => async (req, res) => {
      const playerKey = playerKeyOf(req);

      const checkSender = async (): Promise<void> => void requirePhoneHost(await game.get(), playerKey);

      await checkSender();
      await handle(req, res, {
        by: 'phoneHost',
        checkSender,
        guard: (change) => (state) => {
          requirePhoneHost(state, playerKey);

          return change(state);
        },
      });
    },
  };

  const add = (name: HostActionName, handle: HandleHostAction): void => {
    const { method = 'post', address, senders }: HostActionRow = HOST_ACTIONS[name];
    senders.forEach((sender) => routers[sender][method](address, handlerFor[sender](handle)));
  };

  return { routers, add };
};

export type HostActionRoutes = ReturnType<typeof createHostActionRoutes>;
