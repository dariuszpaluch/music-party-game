// Stealing: after the lock-in the other players get a countdown to pay 1 token and pick another gap of the active
// player's timeline. Pure rules like the rest of `game/`; the timer that ends the window is `clockTimer.ts`.
import { STEAL_COST } from '../../shared/game';
import { refuse } from './gameStore';
import { timerMs } from './settings';
import type { GameState, Player } from './state';
import { reveal, tableOf, withTurn } from './turn';

/**
 * Whether a player could steal now: a phone seat that is not the active player's, with a token.
 * @param player - The player.
 * @param activeId - The active player.
 */
const canSteal = (player: Player, activeId: string): boolean =>
  player.phone && player.id !== activeId && player.tokens >= STEAL_COST;

/**
 * After the lock-in: opens the steal window, or reveals at once when nobody can steal.
 * @param state - Game with a locked gap (step `guessing`).
 * @param nowMs - The time of the lock-in (ms since 1970).
 * @param durationMs - Length of the window; default: the "steal window" setting. 0 or less means no window (tests, e2e).
 * @returns the state, `stealing` with a deadline or already `revealed`.
 */
export const startSteal = (state: GameState, nowMs: number, durationMs = timerMs(state, 'steal')): GameState => {
  const { turn } = tableOf(state);
  if (durationMs <= 0 || !state.players.some((player) => canSteal(player, turn.playerId))) return reveal(state);
  return withTurn(state, {
    step: 'stealing',
    stealEndsAt: nowMs + durationMs,
    stealRemaining: null,
    stealMs: durationMs,
  });
};

/**
 * A challenger pays 1 token and picks a gap of the active player's timeline. The first to pick a gap owns it.
 * @param state - Game in the steal window.
 * @param playerId - Who steals.
 * @param gap - 0 = before the first card of the active player, their timeline length = after the last.
 * @param nowMs - The time now (ms since 1970).
 * @returns the state with the pick and the token paid.
 * @throws HttpError 400 `paused`, `not-stealing` (also after the deadline), `own-turn`, `already-stole`, `no-tokens`, `bad-gap` or `gap-taken`.
 */
export const steal = (state: GameState, playerId: string, gap: number, nowMs: number): GameState => {
  const table = tableOf(state);
  const { turn } = table;
  if (table.paused) return refuse('paused');
  if (turn.step !== 'stealing') return refuse('not-stealing');
  // The timer fires a little after the deadline: a pick in between is too late
  if (turn.stealEndsAt !== null && nowMs >= turn.stealEndsAt) return refuse('not-stealing');
  if (turn.playerId === playerId) return refuse('own-turn');
  const me = state.players.find(({ id }) => id === playerId) ?? refuse('no-player');
  if (turn.steals.some((pick) => pick.playerId === playerId)) return refuse('already-stole');
  if (me.tokens < STEAL_COST) return refuse('no-tokens');
  const length = state.players.find(({ id }) => id === turn.playerId)?.timeline.length ?? 0;
  if (!Number.isInteger(gap) || gap < 0 || gap > length) return refuse('bad-gap');
  if (gap === turn.gap || turn.steals.some((pick) => pick.gap === gap)) return refuse('gap-taken');
  const paid: GameState = {
    ...state,
    players: state.players.map((player) =>
      player.id === playerId ? { ...player, tokens: player.tokens - STEAL_COST } : player,
    ),
  };
  return withTurn(paid, { steals: [...turn.steals, { playerId, gap }] });
};

/**
 * The window ends: reveals when the deadline has passed. Does nothing before it, while paused or outside the window.
 * @param state - Current game.
 * @param nowMs - The time now (ms since 1970).
 * @returns the revealed state, or the same object when it is not time yet.
 */
export const finishSteal = (state: GameState, nowMs: number): GameState => {
  const table = state.table;
  if (!table || table.paused || table.turn.step !== 'stealing') return state;
  return (table.turn.stealEndsAt ?? Infinity) <= nowMs ? reveal(state) : state;
};
