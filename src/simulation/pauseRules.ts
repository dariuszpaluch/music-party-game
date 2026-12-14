// The rules of the host's pause and of the clocks: what a pause and a resume must do to the game, that a frozen clock
// is a paused game, and that every step has the clock it needs. The moves that send them are in `hostMoves.ts`.
import { isDeepStrictEqual } from 'util';

import type { GameState, Table, Turn } from '../server/game/state';
import type { Invariant, Sent } from './harness';

/** The steps a pause can find the turn in: the gap pick, the title, the steal window, a thief who picks, the reveal. */
const PAUSE_STEPS = ['gapPick', 'ask', 'title', 'window', 'thiefPick', 'reveal'] as const;
type PauseStep = (typeof PAUSE_STEPS)[number];

/** A zero count for each step of a pause. */
const stepCounts = (): Record<PauseStep, number> => ({
  gapPick: 0,
  ask: 0,
  title: 0,
  window: 0,
  thiefPick: 0,
  reveal: 0,
});
/** How often a pause and a resume changed a game in each step. The test reads them to check that every step ran. */
export const pauseCounts = stepCounts();
export const resumeCounts = stepCounts();

/** Sets the counts of the pauses and the resumes back to zero. */
export const resetPauseCounts = (): void => {
  Object.assign(pauseCounts, stepCounts());
  Object.assign(resumeCounts, stepCounts());
};

/**
 * The step of a turn, as a pause sees it.
 * @param turn - The turn.
 */
export const stepOf = (turn: Turn): PauseStep => {
  if (turn.step === 'revealed') return 'reveal';
  if (turn.step === 'stealing') return turn.thief?.picking ? 'thiefPick' : 'window';
  return guessingClock(turn);
};

/**
 * The clock of the guessing step: the gap pick, the ask step of a phone, or the title step.
 * @param turn - A turn that guesses.
 */
const guessingClock = (turn: Turn): 'gapPick' | 'ask' | 'title' => {
  if (turn.gap === null) return 'gapPick';
  return turn.ask === 'open' ? 'ask' : 'title';
};

/**
 * The table of a running game.
 * @param state - The stored game.
 */
export const playingTable = (state: GameState): Table | undefined =>
  state.phase === 'playing' ? (state.table ?? undefined) : undefined;

/**
 * Throws when the two games differ: a move that must change nothing.
 * @param before - The game before.
 * @param after - The game after.
 */
export const unchanged = (before: GameState, after: GameState): void => {
  if (!isDeepStrictEqual(before, after)) throw new Error('the game changed, but the move must change nothing');
};

/**
 * What a pause must do: the game is paused, the clock of the turn and the steal window are frozen with the time they
 * had left; a thief who picks keeps the window frozen already. A game that is paused already stays as it is.
 * @param nowMs - The time of the pause.
 */
export const pauseChange =
  (nowMs: number): NonNullable<Sent['changes']> =>
  (before, after) => {
    const was = before.table?.turn;
    const table = after.table;
    if (!was || !table) throw new Error('no table');
    if (before.table?.paused) return unchanged(before, after);
    if (!table.paused) throw new Error('the game is not paused');
    const { turn } = table;
    if (was.clock) {
      const left = Math.max(0, (was.clock.endsAt ?? NaN) - nowMs);
      if (turn.clock?.endsAt !== null || turn.clock.leftMs !== left)
        throw new Error(`the clock is ${JSON.stringify(turn.clock)}, not frozen with ${left} ms left`);
    }
    if (was.step === 'stealing' && !was.thief?.picking) {
      const left = Math.max(0, (was.stealEndsAt ?? NaN) - nowMs);
      if (turn.stealEndsAt !== null || turn.stealRemaining !== left)
        throw new Error(`the window is ${turn.stealEndsAt}/${turn.stealRemaining}, not frozen with ${left} ms left`);
    }
    if (stepOf(turn) !== stepOf(was))
      throw new Error(`the pause moved the turn from ${stepOf(was)} to ${stepOf(turn)}`);
    pauseCounts[stepOf(was)] += 1;
  };

/**
 * What a resume must do: the clock and the steal window run on with the time they had left, counted from now.
 * @param nowMs - The time of the resume.
 */
export const resumeChange =
  (nowMs: number): NonNullable<Sent['changes']> =>
  (before, after) => {
    const was = before.table?.turn;
    const table = after.table;
    if (!was || !table) throw new Error('no table');
    if (table.paused) throw new Error('the game is still paused');
    const { turn } = table;
    if (was.clock) {
      const ends = nowMs + (was.clock.leftMs ?? NaN);
      if (turn.clock?.endsAt !== ends || turn.clock.leftMs !== null)
        throw new Error(`the clock is ${JSON.stringify(turn.clock)}, not running to ${ends}`);
    }
    if (was.step === 'stealing' && !was.thief?.picking) {
      const ends = nowMs + (was.stealRemaining ?? NaN);
      if (turn.stealEndsAt !== ends || turn.stealRemaining !== null)
        throw new Error(`the window is ${turn.stealEndsAt}/${turn.stealRemaining}, not running to ${ends}`);
    }
    if (stepOf(turn) !== stepOf(was))
      throw new Error(`the resume moved the turn from ${stepOf(was)} to ${stepOf(turn)}`);
    resumeCounts[stepOf(was)] += 1;
  };

/** A frozen clock is a paused game and a running one is not: the clocks and the steal window of the turn. */
export const clocksFollowPause: Invariant = ({ phase, table }) => {
  if (phase !== 'playing' || !table) return;
  const { turn, paused } = table;
  if (turn.clock && (turn.clock.endsAt === null) !== paused)
    throw new Error(`paused is ${paused}, but the clock ${turn.clock.name} has endsAt ${turn.clock.endsAt}`);
  if (turn.step === 'stealing' && !turn.thief?.picking && (turn.stealEndsAt === null) !== paused)
    throw new Error(`paused is ${paused}, but the steal window has stealEndsAt ${turn.stealEndsAt}`);
};

/**
 * The clock a step needs, written again here (not taken from the game): the gap pick, the ask and the title step have their
 * clocks, a thief who picks has one, a reveal has the auto-advance unless the host stopped it or a verdict waits.
 * @param turn - The turn.
 * @returns the clock name, or null.
 */
const clockNeeded = (turn: Turn): string | null => {
  if (turn.step === 'guessing') return guessingClock(turn);
  if (turn.step === 'stealing') return turn.thief?.picking ? 'thiefPick' : null;
  return turn.autoNextStopped || turn.answer?.verdict === 'pending' ? null : 'autoNext';
};

/** The turn has the clock of its step: no clock is lost, none is left from an old step, and a stopped auto-advance stays stopped. */
export const clockFitsStep: Invariant = ({ phase, table }) => {
  if (phase !== 'playing' || !table) return;
  const { turn } = table;
  if ((turn.clock?.name ?? null) !== clockNeeded(turn))
    throw new Error(`step ${turn.step} has the clock ${turn.clock?.name ?? null}, not ${clockNeeded(turn)}`);
};
