// The simulator keeps its own stack of the games it saw before each move that the game can undo. It does not read the
// game's undo snapshots, so the check does not mirror the game.
import { isDeepStrictEqual } from 'util';

import type { GameState } from '../server/game/state';
import { UNDO_LIMIT, type UndoMove } from '../shared/game';
import type { Invariant, Sim } from './harness';

export type UndoMark = { before: GameState; move: UndoMove };

const stacks = new WeakMap<Sim, UndoMark[]>();

export const stackOf = (sim: Sim): UndoMark[] => {
  const stack = stacks.get(sim) ?? [];
  stacks.set(sim, stack);

  return stack;
};

export const undoCounts = {
  undone: Object.fromEntries(
    (
      [
        'ask-yes',
        'ask-no',
        'lock-in',
        'reveal',
        'answer',
        'skip',
        'trade',
        'steal',
        'pass',
        'next',
        'disable',
        'repeat',
      ] satisfies UndoMove[]
    ).map((kind) => [kind, 0]),
  ) as Record<UndoMove, number>,
  cleared: 0,
  endedAgain: 0,
  refused: { 'nothing-to-undo': 0, 'stale-undo': 0, paused: 0 },
};

export const resetUndoCounts = (): void => {
  for (const kind of Object.keys(undoCounts.undone) as UndoMove[]) {
    undoCounts.undone[kind] = 0;
  }

  undoCounts.cleared = 0;
  undoCounts.endedAgain = 0;

  for (const reason of Object.keys(undoCounts.refused) as (keyof typeof undoCounts.refused)[]) {
    undoCounts.refused[reason] = 0;
  }
};

export const recordedStep = (before: GameState, after: GameState): boolean =>
  after.undo.length > before.undo.length ||
  (after.undo.length > 0 &&
    after.undo.length === before.undo.length &&
    !isDeepStrictEqual(after.undo.at(-1), before.undo.at(-1)));

/**
 * The kinds of move (the label before its first `(`) that clear the undo steps for good: they would make a snapshot
 * bring back a game that is gone: the end of a game ("play again"), the start of the next one, a player who joins and
 * a player the host removes. (A phone cannot leave by itself: the game has no such route.)
 */
export const CLEARING_MOVES: ReadonlySet<string> = new Set(['playAgain', 'startAgain', 'join', 'remove']);

const NO_STEP = new Set([
  'select',
  'pick',
  'toTitle',
  'outOfTurn',
  'pause',
  'pauseLater',
  'pauseBreak',
  'pauseBreakLater',
  'resume',
  'timePasses',
  'stopAutoNext',
]);

const STEP_OF: Record<string, UndoMove> = {
  askYes: 'ask-yes',
  askNo: 'ask-no',
  'lock-in': 'lock-in',
  toWindow: 'lock-in',
  wrongLock: 'lock-in',
  next: 'next',
  skip: 'skip',
  trade: 'trade',
  verdict: 'answer',
  repeatTurn: 'repeat',
  disableSong: 'disable',
  rightLockIn: 'lock-in',
  claim: 'steal',
  pass: 'pass',
  stealPick: 'steal',
  rightSteal: 'steal',
  wrongSteal: 'steal',
  stealWindowEnds: 'reveal',
  thiefClockRunsOut: 'steal',
};

/**
 * What a clock that runs out does to the undo list: the gap pick drops the card (a reveal) unless a gap was selected
 * (then it is only a tap), the ask step is NIE, the title step locks in, the auto-advance is a "next".
 */
const stepOfClock = (before: GameState): UndoMove | 'none' | undefined => {
  const clock = before.table?.turn.clock?.name;

  if (clock === 'gapPick') {
    return before.table?.turn.selected === null ? 'reveal' : 'none';
  }

  const steps: Partial<Record<string, UndoMove>> = {
    ask: 'ask-no',
    title: 'lock-in',
    autoNext: 'next',
    thiefPick: 'steal',
  };

  return clock && steps[clock];
};

/**
 * The undo step that a move must make: a step or none. A kind that is in neither list is an error of the simulator: a
 * move that sends different routes names the one it sent (`Sent.kind`).
 */
const expectedStep = (kind: string, before: GameState): UndoMove | 'none' => {
  if (NO_STEP.has(kind)) {
    return 'none';
  }

  const step = kind === 'clockRunsOut' ? stepOfClock(before) : STEP_OF[kind];

  if (!step) {
    throw new Error(
      `simulator: the undo rules do not know the move "${kind}" (clock ${before.table?.turn.clock?.name})`,
    );
  }

  return step;
};

const nothingToUndo = async (sim: Sim): Promise<void> => {
  const res = await sim.send('/host/game/undo', { move: 'next', depth: 1 });
  const body = await res.text();

  if (res.status !== 400 || !body.includes('nothing-to-undo')) {
    throw new Error(`after ${sim.lastMove} an undo answered ${res.status} ${body}, not nothing-to-undo`);
  }
};

/**
 * The undo steps of the stored game follow the moves:
 * - a move of a kind that makes a step puts one on the list, a move that makes none leaves the list as it was;
 * - only a clearing move empties the list, and then an undo is refused;
 * - the list holds the same moves as the simulator's stack (which holds at most `UNDO_LIMIT` marks).
 * The stack is updated here, after each accepted move; the undo move checks the game it goes back to.
 */
export const undoSteps: Invariant = async (state, sim, before) => {
  const stack = stackOf(sim);

  if (!before) {
    stack.length = 0;

    return;
  }

  const kind = sim.lastMove;

  if (kind === 'undo') {
    stack.pop();
  } else if (CLEARING_MOVES.has(kind)) {
    if (state.undo.length) {
      throw new Error(`${kind} left ${state.undo.length} undo steps`);
    }

    undoCounts.cleared += stack.length ? 1 : 0;
    stack.length = 0;
    await nothingToUndo(sim);
  } else {
    if (!state.undo.length && before.undo.length) {
      throw new Error(`${kind} cleared the undo steps`);
    }

    const want = expectedStep(kind, before);
    const recorded = recordedStep(before, state);
    const made = state.undo.at(-1)?.move;

    if (want === 'none' && !isDeepStrictEqual(state.undo, before.undo)) {
      throw new Error(`${kind} changed the undo steps`);
    }

    if (want !== 'none' && (!recorded || made !== want)) {
      throw new Error(`${kind} made the undo step ${recorded ? made : 'none'}, not ${want}`);
    }

    if (recorded) {
      stack.push({ before, move: made as UndoMove });
    }

    if (stack.length > UNDO_LIMIT) {
      stack.shift();
    }
  }

  const [stored, seen] = [state.undo.map(({ move }) => move), stack.map(({ move }) => move)];

  if (!isDeepStrictEqual(stored, seen)) {
    throw new Error(`the host can undo [${stored.join(', ')}], the simulator saw [${seen.join(', ')}]`);
  }
};
