import { randomBytes, randomUUID } from 'crypto';
import express from 'express';
import { constants } from 'http2';
import { z } from 'zod';

import type { JoinedPlayer } from '../../shared/game';
import { HttpError, parseWith } from '../core';
import type { ChangeGame, GameDocument } from '../game/gameStore';
import { joinLobby } from '../game/lobby';
import { refuse } from '../game/refusal';
import { removePlayer } from '../game/removal';
import { playerView } from '../game/views';
import type { Hub } from '../realtime/hub';
import { MAX_JOINS_PER_MINUTE, MINUTE_MS } from '../security/limits';
import { createWindowLimit } from '../security/windowLimit';
import type { HostActionRequest, HostActionRoutes } from './hostActionRoutes';
import { playerIdIncludingRemoved, playerKeyCookieOf, playerKeyOf, setPlayerKeyCookie } from './playerKey';

const PLAYER_KEY_BYTES = 24;
const joinSchema = z.object({ name: z.string().max(200), avatar: z.string().max(40).optional() });

type PlayerRouteOptions = {
  game: GameDocument;
  hostActions: HostActionRoutes;
  hub: Hub;
  changeGame: ChangeGame;
  now: () => Date;
};

export const createPlayerRoutes = ({ game, hostActions, hub, changeGame, now }: PlayerRouteOptions) => {
  const router = express.Router();

  const addPlayer = async (
    { name, phone, avatar }: { name: string; phone: boolean; avatar?: string },
    guard: HostActionRequest['guard'] = (change) => change,
  ): Promise<JoinedPlayer> => {
    const joinedPlayer: JoinedPlayer = {
      playerId: randomUUID(),
      playerKey: randomBytes(PLAYER_KEY_BYTES).toString('base64url'),
    };
    await changeGame(
      guard((state) => {
        const { playerId, playerKey } = joinedPlayer;
        const input = { name, id: playerId, playerKey, joinedAt: now().toISOString(), phone, avatar };
        const result = joinLobby(state, input);

        return result.ok ? result.state : refuse(result.error);
      }),
    );

    return joinedPlayer;
  };

  const joins = createWindowLimit(MAX_JOINS_PER_MINUTE, MINUTE_MS, () => now().getTime());
  router.post('/join', async (req, res) => {
    if (!joins.take()) {
      throw new HttpError(constants.HTTP_STATUS_TOO_MANY_REQUESTS, 'too-many-joins');
    }

    const { name, avatar } = parseWith(joinSchema, req.body);
    const joinedPlayer = await addPlayer({ name, phone: true, avatar });
    setPlayerKeyCookie(res, joinedPlayer.playerKey);
    res.json(joinedPlayer);
  });

  router.post('/player/session', async (req, res) => {
    const playerKey = playerKeyOf(req);
    playerIdIncludingRemoved(await game.get(), playerKey);
    setPlayerKeyCookie(res, playerKey as string);
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  router.get('/avatars', async (_req, res) => {
    const { players } = await game.get();
    res.json({ taken: players.map((player) => player.avatar) });
  });

  router.get('/player/view', async (req, res) => {
    const state = await game.get();
    res.json(playerView(state, playerIdIncludingRemoved(state, playerKeyOf(req)), { nowMs: now().getTime() }));
  });

  router.get('/player/events', async (req, res) => {
    const state = await game.get();
    hub.open(
      req,
      res,
      {
        kind: 'player',
        playerId: playerIdIncludingRemoved(state, playerKeyCookieOf(req)),
      },
      state,
    );
  });

  hostActions.add('addPlayer', async (req, res, { guard }) => {
    const { name } = parseWith(joinSchema, req.body);
    await addPlayer({ name, phone: false }, guard);
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });
  hostActions.add('removePlayer', async (req, res, { guard }) => {
    const playerId = String(req.params.playerId);
    await changeGame(guard((state) => removePlayer(state, playerId)));
    res.status(constants.HTTP_STATUS_NO_CONTENT).end();
  });

  return router;
};
