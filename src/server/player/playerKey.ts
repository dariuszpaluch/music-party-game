import type { Request, Response } from 'express';
import { constants } from 'http2';

import { PLAYER_KEY_HEADER } from '../../shared/game';
import { HttpError } from '../core';
import { findPlayerByKey } from '../game/lobby';
import { refuse } from '../game/refusal';
import type { GameState, Player } from '../game/state';
import { readCookie, secretCookieOptions } from '../security/cookies';

const PLAYER_KEY_COOKIE = 'mp_player_key';
/** The names before the rename: a phone that loaded the page before the update still sends them. */
const FORMER_PLAYER_KEY_HEADER = 'X-Player-Token';
const FORMER_PLAYER_KEY_COOKIE = 'mp_seat';
const PLAYER_COOKIE_PATH = '/api/player';
const PLAYER_KEY_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** Throws 404 `no-player-key` when the Player key is missing or unknown: the phone shows the join form. */
export const requirePlayer = (state: GameState, playerKey: unknown): Player => {
  const player = typeof playerKey === 'string' ? findPlayerByKey(state, playerKey) : undefined;

  if (!player) {
    throw new HttpError(constants.HTTP_STATUS_NOT_FOUND, 'no-player-key');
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

/** The id of the player, also of a removed one. Throws 404 `no-player-key` when the Player key is missing or unknown. */
export const playerIdIncludingRemoved = (state: GameState, playerKey: unknown): string => {
  if (typeof playerKey !== 'string') {
    throw new HttpError(constants.HTTP_STATUS_NOT_FOUND, 'no-player-key');
  }

  const removed = state.removed.find((player) => player.playerKey === playerKey);

  return removed?.id ?? requirePlayer(state, playerKey).id;
};

/** Reads the header. The stream sends the cookie instead: `playerKeyCookieOf`. */
export const playerKeyOf = (req: Request): string | undefined =>
  req.get(PLAYER_KEY_HEADER) ?? req.get(FORMER_PLAYER_KEY_HEADER);

/** For the stream only. It uses a cookie because a key in a URL would reach logs and the error tracker. */
export const playerKeyCookieOf = (req: Request): string | undefined =>
  readCookie(req, PLAYER_KEY_COOKIE) ?? readCookie(req, FORMER_PLAYER_KEY_COOKIE);

/** Also clears the cookie with the former name. */
export const setPlayerKeyCookie = (res: Response, playerKey: string): void => {
  res.cookie(PLAYER_KEY_COOKIE, playerKey, {
    ...secretCookieOptions,
    path: PLAYER_COOKIE_PATH,
    maxAge: PLAYER_KEY_COOKIE_MAX_AGE_MS,
  });
  res.clearCookie(FORMER_PLAYER_KEY_COOKIE, { ...secretCookieOptions, path: PLAYER_COOKIE_PATH });
};
