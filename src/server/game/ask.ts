// The ask step "Znasz tytuł i wykonawcę?": after a phone confirms its gap, the active player answers TAK (the title
// step starts) or NIE (the gap is locked in with no answer, and the steal window opens). Its clock is `ask` (`clock.ts`):
// no answer in time is NIE. Pure rules like the rest of `game/`.
import { refuse } from './gameStore';
import type { GameState } from './state';
import { startSteal } from './steal';
import { lockIn, tableOf, withTurn } from './turn';

/**
 * NIE, or the ask clock ran out: the gap is locked in with no answer and no token (no verdict waits for the host), and
 * the steal window opens as after a lock-in.
 * @param state - Game in the ask step.
 * @param nowMs - The time of the lock-in (ms since 1970).
 * @param stealMs - Length of the steal window instead of the setting (tests, e2e).
 * @returns the state in the steal window, or revealed when nobody can steal.
 */
export const giveUp = (state: GameState, nowMs: number, stealMs?: number): GameState => {
  const { turn } = tableOf(state);
  const locked = lockIn(state, turn.playerId, turn.selected ?? turn.gap ?? 0);
  const answer = { title: '', artist: '', mode: 'type' as const, verdict: 'none' as const, tokenGranted: false };
  return startSteal(withTurn(locked, { ask: 'no', answer }), nowMs, stealMs);
};

/**
 * The active player answers "Znasz tytuł i wykonawcę?": TAK starts the title step (`clock.ts` starts its clock), NIE
 * gives up the title (`giveUp`).
 * @param state - Current game.
 * @param playerId - Who answers.
 * @param knows - TAK (true) or NIE (false).
 * @param nowMs - The time now (ms since 1970), to refuse an answer after the deadline.
 * @param stealMs - Length of the steal window NIE opens, instead of the setting (tests, e2e).
 * @returns the new state.
 * @throws HttpError 400 `paused`, `not-your-turn` (another player, or no open ask step) or `time-over`.
 */
export const answerAsk = (
  state: GameState,
  playerId: string,
  knows: boolean,
  nowMs: number,
  stealMs?: number,
): GameState => {
  const { turn, paused } = tableOf(state);
  if (paused) return refuse('paused');
  if (turn.playerId !== playerId || turn.step !== 'guessing' || turn.ask !== 'open') return refuse('not-your-turn');
  if (turn.clock?.endsAt != null && nowMs >= turn.clock.endsAt) return refuse('time-over');
  return knows ? withTurn(state, { ask: 'yes' }) : giveUp(state, nowMs, stealMs);
};
