import { constants } from 'http2';
import { isDeepStrictEqual } from 'util';

import type { GameState } from '../server/game/state';
import { UNDO_LIMIT, type Move } from '../shared/game';
import type { Invariant, Sim } from './harness';
import { selectionOf } from './turnMoves';

export type UndoMark = { before: GameState; move: Move };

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
        'answer',
        'reveal',
        'verdict',
        'skip',
        'trade',
        'steal',
        'pass',
        'next',
        'omit-song',
        'repeat-turn',
      ] satisfies Move[]
    ).map((kind) => [kind, 0]),
  ) as Record<Move, number>,
  cleared: 0,
  endedAgain: 0,
  refused: { 'nothing-to-undo': 0, 'stale-undo': 0, paused: 0 },
};

export const resetUndoCounts = (): void => {
  for (const kind of Object.keys(undoCounts.undone) as Move[]) {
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

/** A snapshot would bring back a game that is gone. The kind is the label of a move before its first `(`. */
export const CLEARING_MOVES: ReadonlySet<string> = new Set(['endGame', 'startNextGame', 'join', 'remove']);

const NO_STEP = new Set([
  'select',
  'confirm',
  'thiefSelection',
  'toAnswerStep',
  'outOfTurn',
  'pause',
  'pauseLater',
  'pauseBreak',
  'pauseBreakLater',
  'resume',
  'timePasses',
  'stopAutoAdvance',
]);

const STEP_OF: Record<string, Move> = {
  askYes: 'ask-yes',
  askNo: 'ask-no',
  answer: 'answer',
  toWindow: 'answer',
  wrongAnswer: 'answer',
  next: 'next',
  skip: 'skip',
  trade: 'trade',
  verdict: 'verdict',
  repeatTurn: 'repeat-turn',
  omitSong: 'omit-song',
  rightAnswer: 'answer',
  claim: 'steal',
  pass: 'pass',
  thiefConfirmedSelection: 'steal',
  rightSteal: 'steal',
  wrongSteal: 'steal',
  stealWindowEnds: 'reveal',
  thiefClockRunsOut: 'steal',
};

const stepOfClock = (before: GameState): Move | 'none' | undefined => {
  const clock = before.table?.turn.clock?.name;

  if (clock === 'selection') {
    return selectionOf(before) === null ? 'reveal' : 'none';
  }

  const steps: Partial<Record<string, Move>> = {
    ask: 'ask-no',
    answerStep: 'answer',
    autoAdvance: 'next',
    thiefSelection: 'steal',
  };

  return clock && steps[clock];
};

const expectedStep = (kind: string, before: GameState): Move | 'none' => {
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

  if (res.status !== constants.HTTP_STATUS_BAD_REQUEST || !body.includes('nothing-to-undo')) {
    throw new Error(`after ${sim.lastMove} an undo answered ${res.status} ${body}, not nothing-to-undo`);
  }
};

/**
 * A move that makes a step puts one on the list. Only a clearing move empties it. The list holds the same moves as the
 * simulator's own stack (at most `UNDO_LIMIT` marks), which this rule updates after each accepted move.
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
      stack.push({ before, move: made as Move });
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
