import { refuse } from './gameStore';
import type { GameState } from './state';
import { startSteal } from './steal';
import { lockIn, tableOf, withTurn } from './turn';

/** Locks in with no answer and no token (no verdict waits), then opens the steal window. */
export const giveUp = (state: GameState, nowMs: number, stealMs?: number): GameState => {
  const { turn } = tableOf(state);
  const locked = lockIn(state, turn.playerId, turn.selected ?? turn.position ?? 0);
  const answer = { title: '', artist: '', mode: 'type' as const, verdict: 'none' as const, tokenGranted: false };

  return startSteal(withTurn(locked, { ask: 'no', answer }), nowMs, stealMs);
};

export const answerAsk = (
  state: GameState,
  playerId: string,
  knows: boolean,
  nowMs: number,
  stealMs?: number,
): GameState => {
  const { turn, paused } = tableOf(state);

  if (paused) {
    return refuse('paused');
  }

  if (turn.playerId !== playerId || turn.step !== 'placing' || turn.ask !== 'open') {
    return refuse('not-your-turn');
  }

  if (turn.clock?.endsAt != null && nowMs >= turn.clock.endsAt) {
    return refuse('time-over');
  }

  return knows ? withTurn(state, { ask: 'yes' }) : giveUp(state, nowMs, stealMs);
};
