import { isOver } from './deadline';
import { refuse } from './refusal';
import type { GameState } from './state';
import { giveAnswer, tableOf, withTurn } from './turn';

/** Gives the Answer with no title and no token (no verdict waits). The Move module opens the Steal window. */
export const giveUp = (state: GameState): GameState => {
  const { turn } = tableOf(state);
  const answered = giveAnswer(state, turn.playerId, turn.selection ?? turn.position ?? 0);
  const answer = { title: '', artist: '', mode: 'type' as const, verdict: 'none' as const, tokenGranted: false };

  return withTurn(answered, { ask: 'no', answer });
};

export const answerAsk = (state: GameState, playerId: string, knows: boolean, nowMs: number): GameState => {
  const { turn, paused } = tableOf(state);

  if (paused) {
    return refuse('paused');
  }

  if (turn.playerId !== playerId || turn.step !== 'placing' || turn.ask !== 'open') {
    return refuse('not-your-turn');
  }

  if (turn.clock && isOver(turn.clock, nowMs)) {
    return refuse('time-over');
  }

  return knows ? withTurn(state, { ask: 'yes' }) : giveUp(state);
};
