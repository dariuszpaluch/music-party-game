// The clocks of a turn: pure rules like the rest of `game/`; the timer that wakes up at a deadline is `clockTimer.ts`.
// The step of the turn decides which clock runs (`clockFor`). After every change `settleClock` starts that clock (or
// clears an old one), so no rule that makes a new turn or a new step has to know about clocks. When the clock runs
// out, `finishClocks` applies its rule. The steal window keeps its own fields (`stealEndsAt`), but runs on the same
// timer; while a thief picks (`thiefPick` clock) the window is frozen (`stealEndsAt` null, `stealRemaining` set).
import type { ClockName, ClockView, UndoMove } from '../../shared/game';
import { giveUp } from './ask';
import { refuse } from './gameStore';
import { clockMs } from './settings';
import type { Clock, GameState, Turn } from './state';
import { finishSteal, startSteal, thiefTimeout } from './steal';
import { confirmGap, lockIn, next, tableOf, withTurn } from './turn';

/**
 * The clock the step of a turn needs.
 * @param turn - The current turn.
 * @returns the clock name, or null when the step has no clock.
 */
const clockFor = (turn: Turn): ClockName | null => {
  // The auto-advance waits for the host's verdict, and does not run after a stop
  if (turn.step === 'revealed') return turn.answer?.verdict === 'pending' || turn.autoNextStopped ? null : 'autoNext';
  if (turn.step === 'stealing') return turn.thief?.picking ? 'thiefPick' : null;
  if (turn.step !== 'guessing') return null;
  if (turn.gap === null) return 'gapPick';
  return turn.ask === 'open' ? 'ask' : 'title';
};

/**
 * The gap pick ran out with no gap selected: the card drops and nobody gets a token, as after a wrong guess but with no gap and no steal
 * window (there was no lock-in). The host goes on with "Następny".
 * @param state - Game while the active player guesses.
 * @returns the revealed state with outcome `timeout`.
 */
const dropCard = (state: GameState): GameState => {
  const table = tableOf(state);
  const { turn } = table;
  return {
    ...state,
    table: {
      ...table,
      discard: [...table.discard, turn.card],
      turn: { ...turn, step: 'revealed', gap: null, selected: null, answer: null, outcome: 'timeout', clock: null },
    },
  };
};

/**
 * The title step ran out: the gap is locked in with no answer, and the steal window opens as after a normal lock-in.
 * After "Wróć" the phone may show another selected gap: the timeout takes that one, as the gap pick does.
 * @param state - Game in the title step.
 * @param nowMs - The time of the lock-in (ms since 1970).
 * @param stealMs - Length of the steal window instead of the setting (tests, e2e).
 * @returns the state in the steal window, or revealed when nobody can steal.
 */
const lockInWithoutAnswer = (state: GameState, nowMs: number, stealMs?: number): GameState => {
  const { turn } = tableOf(state);
  return startSteal(lockIn(state, turn.playerId, turn.selected ?? turn.gap ?? 0), nowMs, stealMs);
};

/** What happens when a clock runs out, and which undo step that makes. */
const CLOCK_ENDS: Record<
  ClockName,
  { move: UndoMove; end: (state: GameState, nowMs: number, stealMs?: number) => GameState }
> = {
  gapPick: { move: 'reveal', end: dropCard },
  // No answer in time is NIE
  ask: { move: 'ask-no', end: giveUp },
  title: { move: 'lock-in', end: lockInWithoutAnswer },
  thiefPick: { move: 'steal', end: thiefTimeout },
  // The same as the host's "Następny" (it may also end the game or start a tie-break)
  autoNext: { move: 'next', end: (state) => next(state) },
};

/**
 * Starts the clock the step needs, or clears one the step no longer has. A clock that runs already keeps its time.
 * Call it after every change (the app's `changeGame` does).
 * @param state - The changed game.
 * @param nowMs - The time now (ms since 1970).
 * @param fixedMs - A length for every clock instead of the settings (e2e: one that never runs out by itself).
 * @returns the game with the right clock; the same object when nothing changes.
 */
export const settleClock = (state: GameState, nowMs: number, fixedMs?: number): GameState => {
  const table = state.phase === 'playing' ? state.table : null;
  if (!table) return state;
  const { turn } = table;
  const name = clockFor(turn);
  if ((turn.clock?.name ?? null) === name) return state;
  if (!name) return withTurn(state, { clock: null });
  const ms = fixedMs ?? clockMs(state, name);
  // A turn that starts in a paused game waits with its full time until "Wznów"
  const clock: Clock = table.paused
    ? { name, endsAt: null, leftMs: ms, ms }
    : { name, endsAt: nowMs + ms, leftMs: null, ms };
  return withTurn(state, { clock });
};

/**
 * The host stops the auto-advance of the reveal: "Następny" goes on by hand. A new turn starts it again.
 * @param state - Game after the reveal.
 * @returns the state with no `autoNext` clock.
 * @throws HttpError 400 `not-revealed`.
 */
export const stopAutoNext = (state: GameState): GameState => {
  if (tableOf(state).turn.step !== 'revealed') return refuse('not-revealed');
  return withTurn(state, { autoNextStopped: true, clock: null });
};

/**
 * Freezes a clock (pause) or runs it on (resume).
 * @param clock - The clock of the turn.
 * @param paused - The new pause value.
 * @param nowMs - The time of the change (ms since 1970).
 * @returns the frozen clock with the time left, or the running one with a new deadline.
 */
export const pauseClock = (clock: Clock, paused: boolean, nowMs: number): Clock =>
  paused
    ? { ...clock, endsAt: null, leftMs: Math.max(0, (clock.endsAt ?? nowMs) - nowMs) }
    : { ...clock, endsAt: nowMs + (clock.leftMs ?? 0), leftMs: null };

/**
 * The next deadline the timer must wake up for: the steal window or the clock of the turn. None while paused.
 * @param state - Current game.
 * @returns the time (ms since 1970), or null.
 */
export const nextDeadline = (state: GameState): number | null => {
  const table = state.phase === 'playing' ? state.table : null;
  if (!table || table.paused) return null;
  const { turn } = table;
  const deadlines = [turn.step === 'stealing' ? turn.stealEndsAt : null, turn.clock?.endsAt ?? null];
  const due = deadlines.filter((at): at is number => at !== null);
  return due.length ? Math.min(...due) : null;
};

/**
 * Applies the rule of a clock that has run out: the steal window reveals, the gap pick takes the selected gap as
 * confirmed (the ask step or the title step opens with its own clock) or drops the card when nothing is selected, the
 * ask step is NIE, the title step locks the gap in with no answer, the thief pick takes the thief's chance (the token is gone).
 * @param state - Current game.
 * @param nowMs - The time now (ms since 1970).
 * @param stealMs - Length of the steal window a title timeout opens, instead of the setting (tests, e2e).
 * @returns the new state and the undo step it makes (null: not a move to undo), or null when no clock has run out (or
 * the game is paused).
 */
export const finishClocks = (
  state: GameState,
  nowMs: number,
  stealMs?: number,
): { state: GameState; move: UndoMove | null } | null => {
  const revealed = finishSteal(state, nowMs);
  if (revealed !== state) return { state: revealed, move: 'reveal' };
  const table = state.phase === 'playing' ? state.table : null;
  const clock = table?.turn.clock;
  if (!table || table.paused || clock?.endsAt == null || clock.endsAt > nowMs) return null;
  const { selected } = table.turn;
  // Like a tap on "Zatwierdź miejsce", which is not a move to undo either
  if (clock.name === 'gapPick' && selected !== null) return { state: confirmGap(state, selected), move: null };
  const { move, end } = CLOCK_ENDS[clock.name];
  return { state: end(state, nowMs, stealMs), move };
};

/**
 * The clock of a turn for a view.
 * @param turn - The current turn.
 * @param nowMs - The time now (ms since 1970).
 * @returns the clock with the time left, or null.
 */
export const clockView = ({ clock }: Turn, nowMs: number): ClockView | null =>
  clock && {
    name: clock.name,
    remainingMs: clock.endsAt === null ? (clock.leftMs ?? 0) : Math.max(0, clock.endsAt - nowMs),
    frozen: clock.endsAt === null,
    durationMs: clock.ms,
  };
