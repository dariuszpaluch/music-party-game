import { HttpError, parseWith } from '@home/core';
import { randomBytes, randomUUID } from 'crypto';
import express, { type Request } from 'express';
import { z } from 'zod';
import type { Seat } from '../../shared/game';
import { refuse, type ChangeGame, type GameDocument } from '../game/gameStore';
import { findPlayerByToken, joinLobby } from '../game/lobby';
import type { GameState, Player } from '../game/state';
import { playerView } from '../game/views';
import type { Hub } from '../realtime/hub';

/** Header with the seat token on JSON requests. The stream sends it as `?token=` (EventSource has no headers). */
export const TOKEN_HEADER = 'X-Player-Token';
const TOKEN_BYTES = 24;
const HTTP_NOT_FOUND = 404;
// Long names get the readable `name-too-long` from the rules; this only caps the body
const joinSchema = z.object({ name: z.string().max(200) });

type PlayerRouteOptions = {
  game: GameDocument;
  hub: Hub;
  changeGame: ChangeGame;
  now: () => Date;
};

/**
 * The seat of the request's token.
 * @param state - Current game.
 * @param token - Token from the header or the query.
 * @returns the player.
 * @throws HttpError 404 `no-seat` when the token is missing or unknown: the phone shows the join form.
 */
export const requireSeat = (state: GameState, token: unknown): Player => {
  const player = typeof token === 'string' ? findPlayerByToken(state, token) : undefined;
  if (!player) throw new HttpError(HTTP_NOT_FOUND, 'no-seat');
  return player;
};

/**
 * The token of a JSON request.
 * @param req - Request.
 */
export const tokenOf = (req: Request): string | undefined => req.get(TOKEN_HEADER);

/**
 * Player API: join, the phone's view and its live stream.
 * @param options - Game, hub, change function and clock.
 * @returns the router.
 */
export const createPlayerRoutes = ({ game, hub, changeGame, now }: PlayerRouteOptions) => {
  const router = express.Router();

  router.post('/join', async (req, res) => {
    const { name } = parseWith(joinSchema, req.body);
    const seat: Seat = { playerId: randomUUID(), token: randomBytes(TOKEN_BYTES).toString('base64url') };
    await changeGame((state) => {
      const result = joinLobby(state, { name, id: seat.playerId, token: seat.token, joinedAt: now().toISOString() });
      return result.ok ? result.state : refuse(result.error);
    });
    res.json(seat);
  });

  router.get('/player/view', async (req, res) => {
    const state = await game.get();
    res.json(playerView(state, requireSeat(state, tokenOf(req)).id));
  });

  router.get('/player/events', async (req, res) => {
    const state = await game.get();
    hub.open(req, res, { kind: 'player', playerId: requireSeat(state, req.query.token).id }, state);
  });

  return router;
};
