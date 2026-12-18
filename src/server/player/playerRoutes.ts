import { randomBytes, randomUUID } from 'crypto';
import express, { type Request, type Response } from 'express';
import { z } from 'zod';

import type { Seat } from '../../shared/game';
import { HttpError, parseWith } from '../core';
import { refuse, type ChangeGame, type GameDocument } from '../game/gameStore';
import { removePlayer } from '../game/hostActions';
import { findPlayerByToken, joinLobby } from '../game/lobby';
import type { GameState, Player } from '../game/state';
import type { createTurnEffects } from '../game/turnEffects';
import { playerView } from '../game/views';
import type { Hub } from '../realtime/hub';
import { readCookie, secretCookieOptions } from '../security/cookies';
import { MAX_JOINS_PER_MINUTE, MINUTE_MS } from '../security/limits';
import { createWindowLimit } from '../security/windowLimit';

export const TOKEN_HEADER = 'X-Player-Token';
/** Carries the seat token for the stream only: a token in a URL would reach logs and the error tracker. */
export const SEAT_COOKIE = 'mp_seat';
const SEAT_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const HTTP_TOO_MANY_REQUESTS = 429;
const TOKEN_BYTES = 24;
const HTTP_NOT_FOUND = 404;
const joinSchema = z.object({ name: z.string().max(200), avatar: z.string().max(40).optional() });

type PlayerRouteOptions = {
  game: GameDocument;
  hub: Hub;
  changeGame: ChangeGame;
  effects: ReturnType<typeof createTurnEffects>;
  now: () => Date;
};

/** Throws 404 `no-seat` when the token is missing or unknown: the phone shows the join form. */
export const requireSeat = (state: GameState, token: unknown): Player => {
  const player = typeof token === 'string' ? findPlayerByToken(state, token) : undefined;

  if (!player) {
    throw new HttpError(HTTP_NOT_FOUND, 'no-seat');
  }

  return player;
};

const seatIdIncludingRemoved = (state: GameState, token: unknown): string => {
  if (typeof token !== 'string') {
    throw new HttpError(HTTP_NOT_FOUND, 'no-seat');
  }

  const removed = state.removed.find((seat) => seat.token === token);

  return removed?.id ?? requireSeat(state, token).id;
};

export const tokenOf = (req: Request): string | undefined => req.get(TOKEN_HEADER);

const setSeatCookie = (res: Response, token: string): void => {
  res.cookie(SEAT_COOKIE, token, {
    ...secretCookieOptions,
    path: '/api/player',
    maxAge: SEAT_COOKIE_MAX_AGE_MS,
  });
};

export const createPlayerRoutes = ({ game, hub, changeGame, effects, now }: PlayerRouteOptions) => {
  const router = express.Router();

  const seatPlayer = async (name: string, phone: boolean, avatar?: string): Promise<Seat> => {
    const seat: Seat = { playerId: randomUUID(), token: randomBytes(TOKEN_BYTES).toString('base64url') };
    await changeGame((state) => {
      const input = { name, id: seat.playerId, token: seat.token, joinedAt: now().toISOString(), phone, avatar };
      const result = joinLobby(state, input);

      return result.ok ? result.state : refuse(result.error);
    });

    return seat;
  };

  const joins = createWindowLimit(MAX_JOINS_PER_MINUTE, MINUTE_MS, () => now().getTime());
  router.post('/join', async (req, res) => {
    if (!joins.take()) {
      throw new HttpError(HTTP_TOO_MANY_REQUESTS, 'too-many-joins');
    }

    const { name, avatar } = parseWith(joinSchema, req.body);
    const seat = await seatPlayer(name, true, avatar);
    setSeatCookie(res, seat.token);
    res.json(seat);
  });

  router.post('/player/session', async (req, res) => {
    const token = tokenOf(req);
    seatIdIncludingRemoved(await game.get(), token);
    setSeatCookie(res, token as string);
    res.status(204).end();
  });

  router.get('/avatars', async (_req, res) => {
    const { players } = await game.get();
    res.json({ taken: players.map((player) => player.avatar) });
  });

  router.get('/player/view', async (req, res) => {
    const state = await game.get();
    res.json(playerView(state, seatIdIncludingRemoved(state, tokenOf(req)), now().getTime()));
  });

  router.get('/player/events', async (req, res) => {
    const state = await game.get();
    hub.open(
      req,
      res,
      {
        kind: 'player',
        playerId: seatIdIncludingRemoved(state, readCookie(req, SEAT_COOKIE)),
      },
      state,
    );
  });

  const host = express.Router();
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

    const activePlayerWentSoNextTurnHasNewSong =
      after.table?.turn.step === 'guessing' && after.table.turn.card.trackId !== before;
    const nobodyLeftToPlay = after.phase === 'ended' || (hadOrder && after.table && !after.table.order.length);

    if (activePlayerWentSoNextTurnHasNewSong) {
      await effects.playTurn();
    } else if (nobodyLeftToPlay) {
      await effects.pauseTurn();
    }

    res.status(204).end();
  });

  return { player: router, host };
};
