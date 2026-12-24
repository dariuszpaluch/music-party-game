import express, { type Router } from 'express';
import { constants } from 'http2';
import { z } from 'zod';

import { ANSWER_MAX_LENGTH, ANSWER_MODES } from '../../shared/game';
import {
  HOST_MOVE_ADDRESSES,
  PHONE_HOST_MOVES,
  PLAYER_MOVE_ADDRESSES,
  type HostMoveData,
  type HostMoveName,
  type PlayerMoveData,
  type PlayerMoveName,
} from '../../shared/moves';
import { parseWith } from '../core';
import type { HostActionRoutes } from '../player/hostActionRoutes';
import { playerKeyOf, requirePlayer } from '../player/playerKey';
import type { SwitchedOffSongs } from '../songs/switchedOffSongs';
import type { ChangeGame, GameDocument } from './gameStore';
import { playMove, type MoveInput } from './move';
import type { GameState } from './state';
import { tableOf } from './table';

/** `null`: the Move carries no data, and the server does not read the body. */
type Fields<Data> = keyof Data extends never ? null : { [Field in keyof Data]-?: z.ZodType<Data[Field]> };

const positionField = z.number().int().min(0);
const typed = z.string().trim().max(ANSWER_MAX_LENGTH).default('');
const answerFields = {
  position: positionField,
  title: typed,
  artist: typed,
  mode: z.enum(ANSWER_MODES).default('type'),
};

/** Gives a reader of the body, which answers 400 when the data is wrong. */
const readerOf = <Data>(fields: Fields<Data>): ((body: unknown) => Data) => {
  const schema = fields && z.object(fields);

  return (body) => (schema ? parseWith(schema, body ?? {}) : {}) as Data;
};

type PlayerMoveIntake<N extends PlayerMoveName> = {
  fields: Fields<PlayerMoveData<N>>;
  toMove: (playerId: string, data: PlayerMoveData<N>) => MoveInput;
};

const PLAYER_MOVES: { [N in PlayerMoveName]: PlayerMoveIntake<N> } = {
  select: {
    fields: { position: positionField },
    toMove: (playerId, { position }) => ({ kind: 'select', playerId, position }),
  },
  confirm: {
    fields: { position: positionField },
    toMove: (playerId, { position }) => ({ kind: 'confirm', by: 'player', playerId, position }),
  },
  ask: {
    fields: { knows: z.boolean() },
    toMove: (playerId, { knows }) => ({ kind: 'ask', playerId, knows }),
  },
  answer: {
    fields: answerFields,
    toMove: (playerId, { position, ...answer }) => ({ kind: 'answer', by: 'player', playerId, position, answer }),
  },
  claimSteal: { fields: null, toMove: (playerId) => ({ kind: 'claim-steal', by: 'player', playerId }) },
  selectSteal: {
    fields: { position: positionField },
    toMove: (playerId, { position }) => ({ kind: 'select-steal', playerId, position }),
  },
  confirmSteal: {
    fields: { position: positionField },
    toMove: (playerId, { position }) => ({ kind: 'steal', by: 'player', playerId, position }),
  },
  pass: { fields: null, toMove: (playerId) => ({ kind: 'pass', playerId }) },
  skip: { fields: null, toMove: (playerId) => ({ kind: 'skip', playerId }) },
  trade: { fields: null, toMove: (playerId) => ({ kind: 'trade', by: 'player', playerId }) },
};

type MoveIntakeOptions = { game: GameDocument; changeGame: ChangeGame; now: () => number };

/**
 * The routes of all Moves of a Phone. Each reads the data (400), finds the player by the Player key (404
 * `no-player-key`), plays the Move (400 with the refusal code) and answers 204 after `changeGame` ends.
 */
export const createPlayerMoveRoutes = ({ game, changeGame, now }: MoveIntakeOptions): Router => {
  const router = express.Router();

  const add = <N extends PlayerMoveName>(name: N): void => {
    const { fields, toMove }: PlayerMoveIntake<N> = PLAYER_MOVES[name];
    const read = readerOf(fields);

    router.post(PLAYER_MOVE_ADDRESSES[name], async (req, res) => {
      const data = read(req.body);
      const { id } = requirePlayer(await game.get(), playerKeyOf(req));
      await changeGame((state) => playMove(state, toMove(id, data), now()));
      res.status(constants.HTTP_STATUS_NO_CONTENT).end();
    });
  };

  (Object.keys(PLAYER_MOVES) as PlayerMoveName[]).forEach((name) => add(name));

  return router;
};

const turnFields = { turnId: z.string() };
const thiefFields = { ...turnFields, playerId: z.string() };

type HostMoveIntake<N extends HostMoveName> = {
  fields: Fields<HostMoveData<N>>;
  toMove: (data: HostMoveData<N>) => MoveInput;
  /** Default: `mayDraw`, the Move waits while the Deck is empty and its next Card still loads. */
  card?: 'mayDraw' | 'neverDraws';
  /** Runs after the change is saved, with the game before it. */
  afterMove?: (before: GameState, switchedOffSongs: SwitchedOffSongs) => Promise<void>;
};

const HOST_MOVES: { [N in HostMoveName]: HostMoveIntake<N> } = {
  next: { fields: { turnId: z.string().optional() }, toMove: ({ turnId }) => ({ kind: 'next', turnId }) },
  stopAutoAdvance: { fields: turnFields, toMove: ({ turnId }) => ({ kind: 'stop-auto-advance', turnId }) },
  verdict: {
    fields: { accepted: z.boolean(), ...turnFields },
    toMove: ({ accepted, turnId }) => ({ kind: 'verdict', accepted, turnId }),
    card: 'neverDraws',
  },
  omitSong: {
    fields: turnFields,
    toMove: ({ turnId }) => ({ kind: 'omit-song', turnId }),
    afterMove: (before, switchedOffSongs) => switchedOffSongs.add(tableOf(before).turn.card.spotifyId),
  },
  repeatTurn: { fields: turnFields, toMove: ({ turnId }) => ({ kind: 'repeat-turn', turnId }) },
  hostConfirm: {
    fields: { ...turnFields, position: positionField },
    toMove: ({ turnId, position }) => ({ kind: 'confirm', by: 'host', turnId, position }),
  },
  hostAnswer: {
    fields: { ...turnFields, ...answerFields },
    toMove: ({ turnId, position, ...answer }) => ({ kind: 'answer', by: 'host', turnId, position, answer }),
  },
  hostClaimSteal: {
    fields: thiefFields,
    toMove: ({ turnId, playerId }) => ({ kind: 'claim-steal', by: 'host', turnId, playerId }),
  },
  hostConfirmSteal: {
    fields: { ...thiefFields, position: positionField },
    toMove: ({ turnId, playerId, position }) => ({ kind: 'steal', by: 'host', turnId, playerId, position }),
  },
  hostCloseStealWindow: { fields: turnFields, toMove: ({ turnId }) => ({ kind: 'reveal', turnId }) },
  hostTrade: {
    fields: { playerId: z.string() },
    toMove: ({ playerId }) => ({ kind: 'trade', by: 'host', playerId }),
  },
};

type HostMoveOptions = {
  hostActions: HostActionRoutes;
  changeGame: ChangeGame;
  /** Never waits for a Card. */
  changeWithoutCard: ChangeGame;
  switchedOffSongs: SwitchedOffSongs;
  now: () => number;
};

/**
 * Adds the routes of all Moves of the Host to `hostActions`: for the TV, and for the Phone host only the
 * `PHONE_HOST_MOVES`. Each reads the data (400), plays the Move (400 with the refusal code) and answers 204 after
 * the change ends.
 */
export const addHostMoves = ({
  hostActions,
  changeGame,
  changeWithoutCard,
  switchedOffSongs,
  now,
}: HostMoveOptions): void => {
  const phoneHostMoves: readonly HostMoveName[] = PHONE_HOST_MOVES;

  const add = <N extends HostMoveName>(name: N): void => {
    const { fields, toMove, card = 'mayDraw', afterMove }: HostMoveIntake<N> = HOST_MOVES[name];
    const read = readerOf(fields);
    const change = card === 'neverDraws' ? changeWithoutCard : changeGame;
    const addRoute = phoneHostMoves.includes(name) ? hostActions.add : hostActions.addForTv;

    addRoute('post', HOST_MOVE_ADDRESSES[name], async (req, res, { guard }) => {
      const move = toMove(read(req.body));
      const { before } = await change(guard((state) => playMove(state, move, now())));
      await afterMove?.(before, switchedOffSongs);
      res.status(constants.HTTP_STATUS_NO_CONTENT).end();
    });
  };

  (Object.keys(HOST_MOVES) as HostMoveName[]).forEach((name) => add(name));
};
