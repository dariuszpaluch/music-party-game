import type { ClockName, ClockView, PlacingClock } from '../../shared/game';
import { giveUp } from './ask';
import { isFrozen, isOver, startDeadline, timeLeft, type Deadline } from './deadline';
import { next } from './nextTurn';
import { refuse } from './refusal';
import { clockMs } from './settings';
import type { GameState, PlacingTurn, PlayingGame, StartedGame, Turn } from './state';
import { endStealWindow, finishSteal, thiefTimeout } from './steal';
import { withTurn } from './table';
import { confirmedPosition, endedTurn, giveAnswer, toConfirmedSelection } from './turn';

const withRunningClock = <Name extends ClockName, Step extends { clock: ({ name: Name } & Deadline) | null }>(
  turn: Step,
  name: Name | null,
  start: (name: Name) => Deadline,
): Step => ((turn.clock?.name ?? null) === name ? turn : { ...turn, clock: name && { name, ...start(name) } });

const placingClock = ({ position, ask }: PlacingTurn): PlacingClock => {
  if (position === null) {
    return 'selection';
  }

  return ask === 'open' ? 'ask' : 'answerStep';
};

const withClock = (turn: Turn, start: (name: ClockName) => Deadline): Turn => {
  switch (turn.step) {
    case 'placing':
      return withRunningClock(turn, placingClock(turn), start);
    case 'stealing':
      return withRunningClock(turn, turn.thief?.selecting ? 'thiefSelection' : null, start);
    case 'revealed':
      return withRunningClock(
        turn,
        turn.answer?.verdict === 'pending' || turn.autoAdvanceStopped ? null : 'autoAdvance',
        start,
      );
  }
};

const dropCard = (state: PlayingGame): PlayingGame => {
  const { table } = state;

  return {
    ...state,
    table: { ...table, droppedCards: [...table.droppedCards, table.turn.card], turn: endedTurn(table.turn, 'timeout') },
  };
};

const giveEmptyAnswer = (state: PlayingGame): PlayingGame =>
  giveAnswer(state, state.table.turn.playerId, confirmedPosition(state));

const CLOCK_ENDS: Readonly<Record<ClockName, (state: PlayingGame, nowMs: number) => StartedGame>> = {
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
export const settleClock = <Game extends GameState>(state: Game, nowMs: number): Game | PlayingGame => {
  if (state.phase !== 'playing') {
    return state;
  }

  const { turn, paused } = state.table;
  const settled = withClock(turn, (name) => startDeadline(clockMs(state, name), nowMs, paused));

  return settled === turn ? state : withTurn(state, settled);
};

/**
 * What every change of the game ends with: `endStealWindow`, then `settleClock`, so a Reveal gets its Clock. A test that
 * calls a rule or `playMove` directly gets the result of a whole change with it.
 */
export const settleGame = <Game extends GameState>(state: Game, nowMs: number): Game | PlayingGame =>
  settleClock(endStealWindow(state), nowMs);

export const stopAutoAdvance = (state: PlayingGame): PlayingGame => {
  const { turn } = state.table;

  if (turn.step !== 'revealed') {
    return refuse('not-revealed');
  }

  return withTurn(state, { ...turn, autoAdvanceStopped: true, clock: null });
};

/** The next deadline in ms since 1970; null while paused. */
export const nextDeadline = (state: GameState): number | null => {
  if (state.phase !== 'playing' || state.table.paused) {
    return null;
  }

  const { turn } = state.table;
  const deadlines = [turn.step === 'stealing' ? turn.stealWindow.endsAt : null, turn.clock?.endsAt ?? null];
  const due = deadlines.filter((at): at is number => at !== null);

  return due.length ? Math.min(...due) : null;
};

/** Null when no deadline ran out. An Answer it gives does not open the Steal window: `playMove` does. */
export const finishClocks = (state: PlayingGame, nowMs: number): { state: StartedGame; ended: ClockEnd } | null => {
  const revealed = finishSteal(state, nowMs);

  if (revealed !== state) {
    return { state: revealed, ended: 'stealWindow' };
  }

  const { paused, turn } = state.table;
  const { clock } = turn;

  if (paused || !clock || !isOver(clock, nowMs)) {
    return null;
  }

  if (turn.step === 'placing' && clock.name === 'selection' && turn.selection !== null) {
    return { state: toConfirmedSelection(state, turn.selection), ended: 'selectionTaken' };
  }

  return { state: CLOCK_ENDS[clock.name](state, nowMs), ended: clock.name };
};

export const clockView = <Name extends ClockName>(
  clock: ({ name: Name } & Deadline) | null,
  nowMs: number,
): ClockView<Name> | null =>
  clock && {
    name: clock.name,
    remainingMs: timeLeft(clock, nowMs),
    frozen: isFrozen(clock),
    durationMs: clock.ms,
  };
