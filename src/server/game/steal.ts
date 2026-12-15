// Stealing: after the lock-in the other players get a countdown to pay 1 token and pick another gap of the active
// player's timeline. Pure rules like the rest of `game/`; the timer that ends the window is `clockTimer.ts`.
import { STEAL_COST } from '../../shared/game';
import { refuse } from './gameStore';
import { timerMs } from './settings';
import type { GameState, Player } from './state';
import { reveal, tableOf, withTurn } from './turn';

/**
 * Whether a player could steal now: not the active player, with a token. A seat without a phone counts too: the host
 * steals for it.
 * @param player - The player.
 * @param activeId - The active player.
 */
const canSteal = (player: Player, activeId: string): boolean => player.id !== activeId && player.tokens >= STEAL_COST;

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
    thief: null,
  });
};

/**
 * Throws unless a thief may act now: the window is open (not paused, not over) and the player is not the active one.
 * @throws HttpError 400 `paused`, `not-stealing` (also after the deadline), `own-turn` or `no-player`.
 */
const checkWindow = (state: GameState, playerId: string, nowMs: number): Player => {
  const table = tableOf(state);
  const { turn } = table;
  if (table.paused) return refuse('paused');
  if (turn.step !== 'stealing') return refuse('not-stealing');
  // The timer fires a little after the deadline: a press in between is too late
  if (turn.stealEndsAt !== null && nowMs >= turn.stealEndsAt) return refuse('not-stealing');
  if (turn.playerId === playerId) return refuse('own-turn');
  return state.players.find(({ id }) => id === playerId) ?? refuse('no-player');
};

/**
 * "Kradnę!": the first challenger to press becomes the thief of this window. The steal clock stops (its time left is
 * kept) and the thief-pick clock starts (`clock.ts`). The token is paid here: a thief who does not pick in time loses
 * it, and one who picks has paid already. The rule works for any player id, so the host can steal for a seat without a phone.
 * @param state - Game in the steal window.
 * @param playerId - Who steals.
 * @param nowMs - The time now (ms since 1970).
 * @returns the state with the thief and the frozen window.
 * @throws HttpError 400 `paused`, `not-stealing`, `own-turn`, `no-player`, `steal-taken` (one thief per window) or `no-tokens`.
 */
export const claimSteal = (state: GameState, playerId: string, nowMs: number): GameState => {
  const me = checkWindow(state, playerId, nowMs);
  const { turn } = tableOf(state);
  if (turn.passed.includes(playerId)) return refuse('already-passed');
  if (turn.thief) return refuse('steal-taken');
  if (me.tokens < STEAL_COST) return refuse('no-tokens');
  const paid: GameState = {
    ...state,
    players: state.players.map((player) =>
      player.id === playerId ? { ...player, tokens: player.tokens - STEAL_COST } : player,
    ),
  };
  return withTurn(paid, {
    thief: { playerId, picking: true },
    stealRemaining: Math.max(0, (turn.stealEndsAt ?? nowMs) - nowMs),
    stealEndsAt: null,
  });
};

/**
 * "Nie kradnę": the player gives up stealing in this window for good. The window runs on (`allPassed` tells when the
 * route may end it early).
 * @param state - Game in the steal window.
 * @param playerId - Who passes.
 * @param nowMs - The time now (ms since 1970).
 * @returns the state with the pass.
 * @throws HttpError 400 `paused`, `not-stealing`, `own-turn`, `no-player`, `already-stole`, `already-passed` or `no-tokens`
 * (a player with no token has passed already).
 */
export const passSteal = (state: GameState, playerId: string, nowMs: number): GameState => {
  const me = checkWindow(state, playerId, nowMs);
  const { turn } = tableOf(state);
  if (turn.thief?.playerId === playerId) return refuse('already-stole');
  if (turn.passed.includes(playerId)) return refuse('already-passed');
  if (me.tokens < STEAL_COST) return refuse('no-tokens');
  return withTurn(state, { passed: [...turn.passed, playerId] });
};

/**
 * Whether the window may end now: every player except the active one has a phone, no thief is picking, and nobody can
 * steal any more: a thief has finished (one thief per window, so the others cannot press, also after a time-out), or
 * every other player passed or has no token. When any other seat has no phone, the window runs its full time (the host
 * steals for that seat or waits; the host has no pass button). Late (pending) players count like the others.
 * @param state - Current game.
 * @returns true in an open steal window that nobody can use any more.
 */
export const allPassed = (state: GameState): boolean => {
  const table = state.table;
  if (!table || table.turn.step !== 'stealing' || table.turn.thief?.picking) return false;
  const { turn } = table;
  const others = state.players.filter(({ id }) => id !== turn.playerId);
  return (
    others.every(({ phone }) => phone) &&
    (!!turn.thief || others.every((player) => !canSteal(player, turn.playerId) || turn.passed.includes(player.id)))
  );
};

/**
 * Ends the window at once when nobody can steal any more (see `allPassed`); the same state otherwise. For the moments
 * that can make the last player unable to act: a pass, the end of a thief's pick.
 * @param state - Game after the change.
 * @returns the revealed state, or the same object.
 */
export const endIfAllPassed = (state: GameState): GameState => (allPassed(state) ? endSteal(state) : state);

/** The steal clock runs on with the time it had when the thief pressed. */
const resumeWindow = (state: GameState, nowMs: number): GameState =>
  withTurn(state, {
    thief: { ...(tableOf(state).turn.thief ?? { playerId: '' }), picking: false },
    stealEndsAt: nowMs + (tableOf(state).turn.stealRemaining ?? 0),
    stealRemaining: null,
  });

/**
 * The thief picks a gap of the active player's timeline (the token was paid at "Kradnę!"). The steal clock runs on.
 * @param state - Game with a thief who is picking.
 * @param playerId - Who steals; must be the thief.
 * @param gap - 0 = before the first card of the active player, their timeline length = after the last.
 * @param nowMs - The time now (ms since 1970).
 * @returns the state with the pick.
 * @throws HttpError 400 `paused`, `not-stealing`, `not-thief`, `time-over` (the thief clock ran out), `bad-gap` or `gap-taken`.
 */
export const steal = (state: GameState, playerId: string, gap: number, nowMs: number): GameState => {
  const table = tableOf(state);
  const { turn } = table;
  if (table.paused) return refuse('paused');
  if (turn.step !== 'stealing') return refuse('not-stealing');
  if (turn.thief?.playerId !== playerId) return refuse('not-thief');
  if (!turn.thief.picking)
    return refuse(turn.steals.some((pick) => pick.playerId === playerId) ? 'already-stole' : 'time-over');
  if (turn.clock?.endsAt != null && nowMs >= turn.clock.endsAt) return refuse('time-over');
  const length = state.players.find(({ id }) => id === turn.playerId)?.timeline.length ?? 0;
  if (!Number.isInteger(gap) || gap < 0 || gap > length) return refuse('bad-gap');
  if (gap === turn.gap) return refuse('gap-taken');
  return endIfAllPassed(resumeWindow(withTurn(state, { steals: [...turn.steals, { playerId, gap }] }), nowMs));
};

/**
 * The thief clock ran out: the thief keeps no pick and the token is gone. The steal clock runs on.
 * @param state - Game with a thief who is picking.
 * @param nowMs - The time now (ms since 1970).
 * @returns the state with the window running again.
 */
export const thiefTimeout = (state: GameState, nowMs: number): GameState => endIfAllPassed(resumeWindow(state, nowMs));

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

/**
 * The host ends the steal window now ("Nikt nie kradnie"): reveals as when the time is up. Refused while a thief picks:
 * the thief has paid and the pick clock decides.
 * @param state - Game in the steal window.
 * @returns the revealed state.
 * @throws HttpError 400 `paused` or `not-stealing`.
 */
export const endSteal = (state: GameState): GameState => {
  const table = tableOf(state);
  if (table.paused) return refuse('paused');
  if (table.turn.step !== 'stealing' || table.turn.thief?.picking) return refuse('not-stealing');
  return reveal(state);
};
