import { isDeepStrictEqual } from 'util';

import type { GameState, PlacingTurn, StealingTurn, Table, Turn } from '../server/game/state';
import type { Invariant, Sent } from './harness';
import { endsWindowEarly } from './reveals';

const PAUSE_STEPS = ['selection', 'ask', 'answerStep', 'window', 'thiefSelection', 'reveal'] as const;
type PauseStep = (typeof PAUSE_STEPS)[number];

const stepCounts = (): Record<PauseStep, number> => ({
  selection: 0,
  ask: 0,
  answerStep: 0,
  window: 0,
  thiefSelection: 0,
  reveal: 0,
});
export const pauseCounts = stepCounts();
export const resumeCounts = stepCounts();

export const resetPauseCounts = (): void => {
  Object.assign(pauseCounts, stepCounts());
  Object.assign(resumeCounts, stepCounts());
};

export const stepOf = (turn: Turn): PauseStep => {
  if (turn.step === 'revealed') {
    return 'reveal';
  }

  if (turn.step === 'stealing') {
    return turn.thief?.selecting ? 'thiefSelection' : 'window';
  }

  return placingClock(turn);
};

const placingClock = (turn: PlacingTurn): 'selection' | 'ask' | 'answerStep' => {
  if (turn.position === null) {
    return 'selection';
  }

  return turn.ask === 'open' ? 'ask' : 'answerStep';
};

const stealWindowOf = (turn: Turn): StealingTurn['stealWindow'] | null =>
  turn.step === 'stealing' ? turn.stealWindow : null;

export const playingTable = (state: GameState): Table | undefined =>
  state.phase === 'playing' ? state.table : undefined;

export const unchanged = (before: GameState, after: GameState): void => {
  if (!isDeepStrictEqual(before, after)) {
    throw new Error('the game changed, but the move must change nothing');
  }
};

/** A thief who selects has a frozen window already. A game that is paused already must stay as it is. */
export const pauseChange =
  (nowMs: number): NonNullable<Sent['changes']> =>
  (before, after) => {
    const was = before.table?.turn;
    const table = after.table;

    if (!was || !table) {
      throw new Error('no table');
    }

    if (before.table?.paused) {
      return unchanged(before, after);
    }

    if (!table.paused) {
      throw new Error('the game is not paused');
    }

    const { turn } = table;

    if (was.clock) {
      const left = Math.max(0, (was.clock.endsAt ?? NaN) - nowMs);

      if (turn.clock?.endsAt !== null || turn.clock.leftMs !== left) {
        throw new Error(`the clock is ${JSON.stringify(turn.clock)}, not frozen with ${left} ms left`);
      }
    }

    if (was.step === 'stealing' && !was.thief?.selecting) {
      const left = Math.max(0, (was.stealWindow.endsAt ?? NaN) - nowMs);
      const stealWindow = stealWindowOf(turn);

      if (stealWindow?.endsAt !== null || stealWindow.leftMs !== left) {
        throw new Error(`the window is ${JSON.stringify(stealWindow)}, not frozen with ${left} ms left`);
      }
    }

    if (stepOf(turn) !== stepOf(was)) {
      throw new Error(`the pause moved the turn from ${stepOf(was)} to ${stepOf(turn)}`);
    }

    pauseCounts[stepOf(was)] += 1;
  };

export const resumeChange =
  (nowMs: number): NonNullable<Sent['changes']> =>
  (before, after) => {
    const was = before.table?.turn;
    const table = after.table;

    if (before.phase !== 'playing' || !was || !table) {
      throw new Error('no table');
    }

    if (table.paused) {
      throw new Error('the game is still paused');
    }

    if (endsWindowEarly({ ...before, table: { ...before.table, paused: false } }, after, 'resume')) {
      return;
    }

    const { turn } = table;

    if (was.clock) {
      const ends = nowMs + (was.clock.leftMs ?? NaN);

      if (turn.clock?.endsAt !== ends || turn.clock.leftMs !== null) {
        throw new Error(`the clock is ${JSON.stringify(turn.clock)}, not running to ${ends}`);
      }
    }

    if (was.step === 'stealing' && !was.thief?.selecting) {
      const ends = nowMs + (was.stealWindow.leftMs ?? NaN);
      const stealWindow = stealWindowOf(turn);

      if (stealWindow?.endsAt !== ends || stealWindow.leftMs !== null) {
        throw new Error(`the window is ${JSON.stringify(stealWindow)}, not running to ${ends}`);
      }
    }

    if (stepOf(turn) !== stepOf(was)) {
      throw new Error(`the resume moved the turn from ${stepOf(was)} to ${stepOf(turn)}`);
    }

    resumeCounts[stepOf(was)] += 1;
  };

/** A clock is frozen exactly when the game is paused. */
export const clocksFollowPause: Invariant = ({ phase, table }) => {
  if (phase !== 'playing') {
    return;
  }

  const { turn, paused } = table;

  if (turn.clock && (turn.clock.endsAt === null) !== paused) {
    throw new Error(`paused is ${paused}, but the clock ${turn.clock.name} has endsAt ${turn.clock.endsAt}`);
  }

  if (turn.step === 'stealing' && !turn.thief?.selecting && (turn.stealWindow.endsAt === null) !== paused) {
    throw new Error(`paused is ${paused}, but the steal window has endsAt ${turn.stealWindow.endsAt}`);
  }
};

const clockNeeded = (turn: Turn): string | null => {
  if (turn.step === 'placing') {
    return placingClock(turn);
  }

  if (turn.step === 'stealing') {
    return turn.thief?.selecting ? 'thiefSelection' : null;
  }

  return turn.autoAdvanceStopped || turn.answer?.verdict === 'pending' ? null : 'autoAdvance';
};

/** A stopped auto-advance stays stopped. */
export const clockFitsStep: Invariant = ({ phase, table }) => {
  if (phase !== 'playing') {
    return;
  }

  const { turn } = table;

  if ((turn.clock?.name ?? null) !== clockNeeded(turn)) {
    throw new Error(`step ${turn.step} has the clock ${turn.clock?.name ?? null}, not ${clockNeeded(turn)}`);
  }
};
