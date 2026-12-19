import type { Move } from '../../shared/game';
import { answerAsk } from './ask';
import { finishClocks } from './clock';
import type { GameState } from './state';
import { startSteal } from './steal';
import { giveAnswer, type GivenAnswer, tableOf } from './turn';
import { recordUndo } from './undo';

/** `by: 'host'` is the host playing for a Phoneless player: their Answer is not refused after the clock. */
export type MoveInput =
  | { kind: 'answer'; playerId: string; position: number; answer: GivenAnswer; by: 'player' | 'host' }
  | { kind: 'ask'; playerId: string; knows: boolean }
  | { kind: 'clock-end' };

type Played = { state: GameState; undo: Move | null; playerId: string | null };

const MOVES_THAT_OPEN_STEAL_WINDOW: readonly Move[] = ['answer', 'ask-no'];

const playClockEnd = (state: GameState, nowMs: number): Played => {
  const due = finishClocks(state, nowMs);

  if (!due) {
    return { state, undo: null, playerId: null };
  }

  const playerId = due.move === 'next' ? null : tableOf(state).turn.playerId;

  return { state: due.state, undo: due.move, playerId };
};

const playRule = (state: GameState, move: MoveInput, nowMs: number): Played => {
  switch (move.kind) {
    case 'answer': {
      const { playerId, position, answer, by } = move;
      const answered = giveAnswer(state, playerId, position, answer, by === 'player' ? nowMs : undefined);

      return { state: answered, undo: 'answer', playerId };
    }

    case 'ask': {
      const { playerId, knows } = move;

      return { state: answerAsk(state, playerId, knows, nowMs), undo: knows ? 'ask-yes' : 'ask-no', playerId };
    }

    case 'clock-end':
      return playClockEnd(state, nowMs);
  }
};

/**
 * Plays one Move: the rule, then its follow-on rule (an Answer opens the Steal window), then its undo step.
 * Throws a `Refusal` when a rule says no. Call it inside `changeGame`, which applies the test clock lengths.
 */
export const playMove = (state: GameState, move: MoveInput, nowMs: number): GameState => {
  const played = playRule(state, move, nowMs);
  const followed =
    played.undo && MOVES_THAT_OPEN_STEAL_WINDOW.includes(played.undo) ? startSteal(played.state, nowMs) : played.state;

  return played.undo ? recordUndo(state, played.undo, played.playerId, followed) : followed;
};
