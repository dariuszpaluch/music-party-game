import { HttpError, parseWith } from '@home/core';
import { randomBytes, randomUUID } from 'crypto';
import express, { type Request } from 'express';
import { z } from 'zod';

import type { Seat } from '../../shared/game';
import { refuse, type ChangeGame, type GameDocument } from '../game/gameStore';
import { removePlayer } from '../game/hostActions';
import { findPlayerByToken, joinLobby } from '../game/lobby';
import type { GameState, Player } from '../game/state';
import type { createStealTimer } from '../game/stealTimer';
import type { createTurnEffects } from '../game/turnEffects';
import { playerView } from '../game/views';
import type { Hub } from '../realtime/hub';

/** Header with the seat token on JSON requests. The stream sends it as `?token=` (EventSource has no headers). */
export const TOKEN_HEADER = 'X-Player-Token';
const TOKEN_BYTES = 24;
const HTTP_NOT_FOUND = 404;
// Long names get the readable `name-too-long` from the rules; this only caps the body
const joinSchema = z.object({ name: z.string().max(200), avatar: z.string().max(40).optional() });

type PlayerRouteOptions = {
  game: GameDocument;
  hub: Hub;
  changeGame: ChangeGame;
  effects: ReturnType<typeof createTurnEffects>;
  stealTimer: ReturnType<typeof createStealTimer>;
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
 * The player id of a token, also when the host has removed that seat (the phone then gets the "removed" view).
 * @param state - Current game.
 * @param token - Token from the header or the query.
 * @returns the id.
 * @throws HttpError 404 `no-seat` for a missing or unknown token.
 */
const seatIdOf = (state: GameState, token: unknown): string => {
  if (typeof token !== 'string') throw new HttpError(HTTP_NOT_FOUND, 'no-seat');
  const removed = state.removed.find((seat) => seat.token === token);
  return removed?.id ?? requireSeat(state, token).id;
};

/**
 * The token of a JSON request.
 * @param req - Request.
 */
export const tokenOf = (req: Request): string | undefined => req.get(TOKEN_HEADER);

/**
 * Player API: join, the phone's view and its live stream; and the host's calls that add or remove a player.
 * @param options - Game, hub, change function, music effects and clock.
 * @returns `player` (mount under `/api`) and `host` (mount under `/api/host`).
 */
export const createPlayerRoutes = ({ game, hub, changeGame, effects, stealTimer, now }: PlayerRouteOptions) => {
  const router = express.Router();

  /** Seats a new player (lobby or late join) and returns the seat. */
  const seatPlayer = async (name: string, phone: boolean, avatar?: string): Promise<Seat> => {
    const seat: Seat = { playerId: randomUUID(), token: randomBytes(TOKEN_BYTES).toString('base64url') };
    await changeGame((state) => {
      const input = { name, id: seat.playerId, token: seat.token, joinedAt: now().toISOString(), phone, avatar };
      const result = joinLobby(state, input);
      return result.ok ? result.state : refuse(result.error);
    });
    return seat;
  };

  router.post('/join', async (req, res) => {
    const { name, avatar } = parseWith(joinSchema, req.body);
    res.json(await seatPlayer(name, true, avatar));
  });

  // The join form greys these out. It may be a little old, so the server checks the pick again at the join
  router.get('/avatars', async (_req, res) => {
    const { players } = await game.get();
    res.json({ taken: players.map((player) => player.avatar) });
  });

  router.get('/player/view', async (req, res) => {
    const state = await game.get();
    res.json(playerView(state, seatIdOf(state, tokenOf(req)), now().getTime()));
  });

  router.get('/player/events', async (req, res) => {
    const state = await game.get();
    hub.open(req, res, { kind: 'player', playerId: seatIdOf(state, req.query.token) }, state);
  });

  const host = express.Router();
  // A player without a phone: the same name rules and the same late-join rule as a phone join
  host.post('/players', async (req, res) => {
    const { name } = parseWith(joinSchema, req.body);
    await seatPlayer(name, false);
    res.status(204).end();
  });
  host.delete('/players/:id', async (req, res) => {
    let before: string | undefined;
    let hadOrder = false;
    const after = await changeGame((state) => {
      before = state.table?.turn.card.trackId;
      hadOrder = Boolean(state.table?.order.length);
      return removePlayer(state, req.params.id);
    });
    // The active player went: the next turn has a new song
    if (after.table?.turn.step === 'guessing' && after.table.turn.card.trackId !== before) await effects.playTurn();
    // Nobody is left to play, or the game ended: the state is not paused, but the song must stop
    else if (after.phase === 'ended' || (hadOrder && after.table && !after.table.order.length)) {
      await effects.pauseTurn();
    }
    await stealTimer.sync();
    res.status(204).end();
  });
  return { player: router, host };
};
