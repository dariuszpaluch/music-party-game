import type { ClockName, ClockView, Move } from '../../shared/game';
import { giveUp } from './ask';
import { refuse } from './gameStore';
import { clockMs } from './settings';
import type { Clock, GameState, Turn } from './state';
import { finishSteal, startSteal, thiefTimeout } from './steal';
import { confirmGap, lockIn, next, tableOf, withTurn } from './turn';

const clockFor = (turn: Turn): ClockName | null => {
  if (turn.step === 'revealed') {
    return turn.answer?.verdict === 'pending' || turn.autoAdvanceStopped ? null : 'autoAdvance';
  }

  if (turn.step === 'stealing') {
    return turn.thief?.picking ? 'thiefPick' : null;
  }

  if (turn.step !== 'placing') {
    return null;
  }

  if (turn.position === null) {
    return 'gapPick';
  }

  return turn.ask === 'open' ? 'ask' : 'answerStep';
};

const dropCard = (state: GameState): GameState => {
  const table = tableOf(state);
  const { turn } = table;

  return {
    ...state,
    table: {
      ...table,
      droppedCards: [...table.droppedCards, turn.card],
      turn: {
        ...turn,
        step: 'revealed',
        position: null,
        selected: null,
        answer: null,
        outcome: 'timeout',
        clock: null,
      },
    },
  };
};

const lockInWithoutAnswer = (state: GameState, nowMs: number, stealMs?: number): GameState => {
  const { turn } = tableOf(state);

  return startSteal(lockIn(state, turn.playerId, turn.selected ?? turn.position ?? 0), nowMs, stealMs);
};

const CLOCK_ENDS: Record<
  ClockName,
  { move: Move; end: (state: GameState, nowMs: number, stealMs?: number) => GameState }
> = {
  gapPick: { move: 'reveal', end: dropCard },
  ask: { move: 'ask-no', end: giveUp },
  answerStep: { move: 'lock-in', end: lockInWithoutAnswer },
  thiefPick: { move: 'steal', end: thiefTimeout },
  autoAdvance: { move: 'next', end: (state) => next(state) },
};

/** Starts the clock of the current step, or clears an old one. A running clock keeps its time. */
export const settleClock = (state: GameState, nowMs: number, fixedMs?: number): GameState => {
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

  const ms = fixedMs ?? clockMs(state, name);
  const clock: Clock = table.paused
    ? { name, endsAt: null, leftMs: ms, ms }
    : { name, endsAt: nowMs + ms, leftMs: null, ms };

  return withTurn(state, { clock });
};

export const stopAutoAdvance = (state: GameState): GameState => {
  if (tableOf(state).turn.step !== 'revealed') {
    return refuse('not-revealed');
  }

  return withTurn(state, { autoAdvanceStopped: true, clock: null });
};

export const pauseClock = (clock: Clock, paused: boolean, nowMs: number): Clock =>
  paused
    ? { ...clock, endsAt: null, leftMs: Math.max(0, (clock.endsAt ?? nowMs) - nowMs) }
    : { ...clock, endsAt: nowMs + (clock.leftMs ?? 0), leftMs: null };

/** The next deadline in ms since 1970; null while paused. */
export const nextDeadline = (state: GameState): number | null => {
  const table = state.phase === 'playing' ? state.table : null;

  if (!table || table.paused) {
    return null;
  }

  const { turn } = table;
  const deadlines = [turn.step === 'stealing' ? turn.stealEndsAt : null, turn.clock?.endsAt ?? null];
  const due = deadlines.filter((at): at is number => at !== null);

  return due.length ? Math.min(...due) : null;
};

/** Returns the undo step it makes (null: not a move to undo). */
export const finishClocks = (
  state: GameState,
  nowMs: number,
  stealMs?: number,
): { state: GameState; move: Move | null } | null => {
  const revealed = finishSteal(state, nowMs);

  if (revealed !== state) {
    return { state: revealed, move: 'reveal' };
  }

  const table = state.phase === 'playing' ? state.table : null;
  const clock = table?.turn.clock;

  if (!table || table.paused || clock?.endsAt == null || clock.endsAt > nowMs) {
    return null;
  }

  const { selected } = table.turn;

  if (clock.name === 'gapPick' && selected !== null) {
    return { state: confirmGap(state, selected), move: null };
  }

  const { move, end } = CLOCK_ENDS[clock.name];

  return { state: end(state, nowMs, stealMs), move };
};

export const clockView = ({ clock }: Turn, nowMs: number): ClockView | null =>
  clock && {
    name: clock.name,
    remainingMs: clock.endsAt === null ? (clock.leftMs ?? 0) : Math.max(0, clock.endsAt - nowMs),
    frozen: clock.endsAt === null,
    durationMs: clock.ms,
  };
