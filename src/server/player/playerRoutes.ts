import { randomBytes, randomUUID } from 'crypto';
import express, { type Request, type Response } from 'express';
import { z } from 'zod';

import type { JoinedPlayer } from '../../shared/game';
import { HttpError, parseWith } from '../core';
import type { ChangeGame, GameDocument } from '../game/gameStore';
import { removePlayer } from '../game/hostActions';
import { findPlayerByKey, joinLobby } from '../game/lobby';
import { refuse } from '../game/refusal';
import type { GameState, Player } from '../game/state';
import { playerView } from '../game/views';
import type { Hub } from '../realtime/hub';
import { readCookie, secretCookieOptions } from '../security/cookies';
import { MAX_JOINS_PER_MINUTE, MINUTE_MS } from '../security/limits';
import { createWindowLimit } from '../security/windowLimit';
import type { HostActionRoutes, HostActionSender } from './hostActionRoutes';

export const PLAYER_KEY_HEADER = 'X-Player-Key';
/** Carries the Player key for the stream only: a key in a URL would reach logs and the error tracker. */
export const PLAYER_KEY_COOKIE = 'mp_player_key';
/** The names before the rename: a phone that loaded the page before the update still sends them. */
const FORMER_PLAYER_KEY_HEADER = 'X-Player-Token';
const FORMER_PLAYER_KEY_COOKIE = 'mp_seat';
const PLAYER_COOKIE_PATH = '/api/player';
const PLAYER_KEY_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const HTTP_TOO_MANY_REQUESTS = 429;
const PLAYER_KEY_BYTES = 24;
const HTTP_NOT_FOUND = 404;
const joinSchema = z.object({ name: z.string().max(200), avatar: z.string().max(40).optional() });

type PlayerRouteOptions = {
  game: GameDocument;
  hostActions: HostActionRoutes;
  hub: Hub;
  changeGame: ChangeGame;
  now: () => Date;
};

/** Throws 404 `no-player-key` when the Player key is missing or unknown: the phone shows the join form. */
export const requirePlayer = (state: GameState, playerKey: unknown): Player => {
  const player = typeof playerKey === 'string' ? findPlayerByKey(state, playerKey) : undefined;

  if (!player) {
    throw new HttpError(HTTP_NOT_FOUND, 'no-player-key');
  }

  return player;
};

/**
 * The one check of a host action sent from a phone: the Player key must belong to the current Phone host. Call it
 * inside the change, so each request reads the current choice of the Phone host. Refuses `not-phone-host`.
 */
export const requirePhoneHost = (state: GameState, playerKey: unknown): Player => {
  const player = typeof playerKey === 'string' ? findPlayerByKey(state, playerKey) : undefined;

  return player && player.id === state.settings.phoneHost ? player : refuse('not-phone-host');
};

const playerIdIncludingRemoved = (state: GameState, playerKey: unknown): string => {
  if (typeof playerKey !== 'string') {
    throw new HttpError(HTTP_NOT_FOUND, 'no-player-key');
  }

  const removed = state.removed.find((player) => player.playerKey === playerKey);

  return removed?.id ?? requirePlayer(state, playerKey).id;
};

export const playerKeyOf = (req: Request): string | undefined =>
  req.get(PLAYER_KEY_HEADER) ?? req.get(FORMER_PLAYER_KEY_HEADER);

const playerKeyCookieOf = (req: Request): string | undefined =>
  readCookie(req, PLAYER_KEY_COOKIE) ?? readCookie(req, FORMER_PLAYER_KEY_COOKIE);

const setPlayerKeyCookie = (res: Response, playerKey: string): void => {
  res.cookie(PLAYER_KEY_COOKIE, playerKey, {
    ...secretCookieOptions,
    path: PLAYER_COOKIE_PATH,
    maxAge: PLAYER_KEY_COOKIE_MAX_AGE_MS,
  });
  res.clearCookie(FORMER_PLAYER_KEY_COOKIE, { ...secretCookieOptions, path: PLAYER_COOKIE_PATH });
};

export const createPlayerRoutes = ({ game, hostActions, hub, changeGame, now }: PlayerRouteOptions) => {
  const router = express.Router();

  const addPlayer = async (
    { name, phone, avatar }: { name: string; phone: boolean; avatar?: string },
    guard: HostActionSender['guard'] = (change) => change,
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
      throw new HttpError(HTTP_TOO_MANY_REQUESTS, 'too-many-joins');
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
    res.status(204).end();
  });

  router.get('/avatars', async (_req, res) => {
    const { players } = await game.get();
    res.json({ taken: players.map((player) => player.avatar) });
  });

  router.get('/player/view', async (req, res) => {
    const state = await game.get();
    res.json(playerView(state, playerIdIncludingRemoved(state, playerKeyOf(req)), now().getTime()));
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

  hostActions.add('post', '/players', async (req, res, { guard }) => {
    const { name } = parseWith(joinSchema, req.body);
    await addPlayer({ name, phone: false }, guard);
    res.status(204).end();
  });
  hostActions.add('delete', '/players/:id', async (req, res, { guard }) => {
    const id = String(req.params.id);
    await changeGame(guard((state) => removePlayer(state, id)));
    res.status(204).end();
  });

  return router;
};
