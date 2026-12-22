import express, { type Router } from 'express';
import { z } from 'zod';

import { ANSWER_MAX_LENGTH, ANSWER_MODES } from '../../shared/game';
import { PLAYER_MOVE_ADDRESSES, type PlayerMoveData, type PlayerMoveName } from '../../shared/moves';
import { parseWith } from '../core';
import { playerKeyOf, requirePlayer } from '../player/playerRoutes';
import type { ChangeGame, GameDocument } from './gameStore';
import { playMove, type MoveInput } from './move';

/** `null`: the Move carries no data, and the server does not read the body. */
type Fields<Data> = keyof Data extends never ? null : { [Field in keyof Data]: z.ZodType<Data[Field]> };

export const positionField = z.number().int().min(0);
const typed = z.string().trim().max(ANSWER_MAX_LENGTH).default('');
export const answerFields: Fields<PlayerMoveData<'answer'>> = {
  position: positionField,
  title: typed,
  artist: typed,
  mode: z.enum(ANSWER_MODES).default('type'),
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
    const schema = fields && z.object(fields);

    router.post(PLAYER_MOVE_ADDRESSES[name], async (req, res) => {
      const data = (schema ? parseWith(schema, req.body) : {}) as PlayerMoveData<N>;
      const { id } = requirePlayer(await game.get(), playerKeyOf(req));
      await changeGame((state) => playMove(state, toMove(id, data), now()));
      res.status(204).end();
    });
  };

  (Object.keys(PLAYER_MOVES) as PlayerMoveName[]).forEach((name) => add(name));

  return router;
};
