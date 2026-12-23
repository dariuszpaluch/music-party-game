import type { ClockName, ClockView } from '../../shared/game';
import { giveUp } from './ask';
import { isFrozen, isOver, startDeadline, timeLeft } from './deadline';
import { next } from './nextTurn';
import { refuse } from './refusal';
import { clockMs } from './settings';
import type { GameState, Turn } from './state';
import { finishSteal, thiefTimeout } from './steal';
import { tableOf, withTurn } from './table';
import { endedTurn, toConfirmedSelection, giveAnswer } from './turn';

const clockFor = (turn: Turn): ClockName | null => {
  if (turn.step === 'revealed') {
    return turn.answer?.verdict === 'pending' || turn.autoAdvanceStopped ? null : 'autoAdvance';
  }

  if (turn.step === 'stealing') {
    return turn.thief?.selecting ? 'thiefSelection' : null;
  }

  if (turn.step !== 'placing') {
    return null;
  }

  if (turn.position === null) {
    return 'selection';
  }

  return turn.ask === 'open' ? 'ask' : 'answerStep';
};

const dropCard = (state: GameState): GameState => {
  const table = tableOf(state);

  return {
    ...state,
    table: { ...table, droppedCards: [...table.droppedCards, table.turn.card], turn: endedTurn(table.turn, 'timeout') },
  };
};

const giveEmptyAnswer = (state: GameState): GameState => {
  const { turn } = tableOf(state);

  return giveAnswer(state, turn.playerId, turn.selection ?? turn.position ?? 0);
};

const CLOCK_ENDS: Readonly<Record<ClockName, (state: GameState, nowMs: number) => GameState>> = {
  selection: dropCard,
  ask: giveUp,
  answerStep: giveEmptyAnswer,
  thiefSelection: thiefTimeout,
  autoAdvance: (state) => next(state),
};

/**
 * The deadline that ran out: the Steal window or the Clock of the step. `selectionTaken`: the Selection clock ran out
 * with a tapped Position, which becomes the Confirmed selection.
 */
export type ClockEnd = ClockName | 'stealWindow' | 'selectionTaken';

/** Starts the clock of the current step, or clears an old one. A running clock keeps its time. */
export const settleClock = (state: GameState, nowMs: number): GameState => {
  const table = state.phase === 'playing' ? state.table : null;

  if (!table) {
    return state;
  }

  const { turn } = table;
  const name = clockFor(turn);

  if ((turn.clock?.name ?? null) === name) {
    return state;
  }

  if (!name) {
    return withTurn(state, { clock: null });
  }

  return withTurn(state, { clock: { name, ...startDeadline(clockMs(state, name), nowMs, table.paused) } });
};

export const stopAutoAdvance = (state: GameState): GameState => {
  if (tableOf(state).turn.step !== 'revealed') {
    return refuse('not-revealed');
  }

  return withTurn(state, { autoAdvanceStopped: true, clock: null });
};

/** The next deadline in ms since 1970; null while paused. */
export const nextDeadline = (state: GameState): number | null => {
  const table = state.phase === 'playing' ? state.table : null;

  if (!table || table.paused) {
    return null;
  }

  const { turn } = table;
  const deadlines = [turn.step === 'stealing' ? (turn.stealWindow?.endsAt ?? null) : null, turn.clock?.endsAt ?? null];
  const due = deadlines.filter((at): at is number => at !== null);

  return due.length ? Math.min(...due) : null;
};

/** Null when no deadline ran out. An Answer it gives does not open the Steal window: `playMove` does. */
export const finishClocks = (state: GameState, nowMs: number): { state: GameState; ended: ClockEnd } | null => {
  const revealed = finishSteal(state, nowMs);

  if (revealed !== state) {
    return { state: revealed, ended: 'stealWindow' };
  }

  const table = state.phase === 'playing' ? state.table : null;
  const clock = table?.turn.clock;

  if (!table || table.paused || !clock || !isOver(clock, nowMs)) {
    return null;
  }

  const { selection } = table.turn;

  if (clock.name === 'selection' && selection !== null) {
    return { state: toConfirmedSelection(state, selection), ended: 'selectionTaken' };
  }

  return { state: CLOCK_ENDS[clock.name](state, nowMs), ended: clock.name };
};

export const clockView = ({ clock }: Turn, nowMs: number): ClockView | null =>
  clock && {
    name: clock.name,
    remainingMs: timeLeft(clock, nowMs),
    frozen: isFrozen(clock),
    durationMs: clock.ms,
  };
