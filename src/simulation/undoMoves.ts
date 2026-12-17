// The game must be exactly as the simulator saw it before the undone move (`undoRules.ts` keeps those games).
import fc from 'fast-check';
import { isDeepStrictEqual } from 'util';

import type { GameState } from '../server/game/state';
import { UNDO_MOVES } from '../shared/game';
import { disabledCount, move, queueIds, type Sent, type Sim, type SimCommand } from './harness';
import { stackOf, undoCounts, type UndoMark } from './undoRules';

type Refusal = keyof typeof undoCounts.refused;

const childPath = (path: string, key: string, isArray: boolean): string => {
  if (isArray) {
    return `${path}[${key}]`;
  }

  return path ? `${path}.${key}` : key;
};

const differsAt = (a: unknown, b: unknown, path = ''): string | null => {
  if (isDeepStrictEqual(a, b)) {
    return null;
  }

  const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

  if (isObject(a) && isObject(b) && Array.isArray(a) === Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);

    for (const key of keys) {
      const inner = differsAt(a[key], b[key], childPath(path, key, Array.isArray(a)));

      if (inner) {
        return inner;
      }
    }
  }

  return path || 'the game';
};

/**
 * The game without what an undo changes on purpose: the undo steps, the pause, and the deadlines of the turn (they start
 * again, the next function checks them). A deck with only Spotify links loads cards in the background, so the cards
 * still to come are compared as a queue, and the loaded cards only as far as the other game has them.
 */
const withoutDeadlines = (state: GameState, loaded: number): unknown => ({
  ...state,
  undo: [],
  table: state.table && {
    ...state.table,
    deck: state.table.deck.slice(0, loaded),
    upcoming: [],
    queue: queueIds(state.table),
    paused: false,
    turn: { ...state.table.turn, clock: null, stealEndsAt: null, stealRemaining: null },
  },
});

/**
 * What an undo must do: the game is as it was before the move (the cards the move drew are on top of the deck again),
 * not paused, the clock of the step and the steal window start again with their full time, and the list of disabled
 * songs gives the song back when the undone move was a disable.
 */
const undoRestores =
  (mark: UndoMark, nowMs: number): NonNullable<Sent['changes']> =>
  (_before, after) => {
    const { before: want } = mark;
    const where = differsAt(
      withoutDeadlines(want, want.table?.deck.length ?? 0),
      withoutDeadlines(after, want.table?.deck.length ?? 0),
    );

    if (where) {
      throw new Error(`the game is not as it was before the undone ${mark.move}: ${where} differs`);
    }

    const [was, turn] = [want.table?.turn, after.table?.turn];

    if (!was || !turn) {
      return;
    }

    if (after.table?.paused) {
      throw new Error('the game is paused after an undo');
    }

    const clock = was.clock && { name: was.clock.name, endsAt: nowMs + was.clock.ms, leftMs: null, ms: was.clock.ms };

    if (!isDeepStrictEqual(turn.clock, clock ?? null)) {
      throw new Error(`the clock is ${JSON.stringify(turn.clock)}, not ${JSON.stringify(clock)} (a full time)`);
    }

    // A window that was open starts again with its full length; a thief who picks keeps it frozen as it was
    const open = was.step === 'stealing' && !was.thief?.picking;
    const [ends, left] = open ? [nowMs + was.stealMs, null] : [was.stealEndsAt, was.stealRemaining];

    if (turn.stealEndsAt !== ends || turn.stealRemaining !== left) {
      throw new Error(`the steal window is ${turn.stealEndsAt}/${turn.stealRemaining}, not ${ends}/${left}`);
    }
  };

const refusalOf = ({
  hasUndo,
  isStale,
  isPaused,
}: {
  hasUndo: boolean;
  isStale: boolean;
  isPaused: boolean;
}): Refusal | null => {
  if (!hasUndo) {
    return 'nothing-to-undo';
  }

  if (isStale) {
    return 'stale-undo';
  }

  return isPaused ? 'paused' : null;
};

const sendUndo = async (sim: Sim, state: GameState, stale: 'depth' | 'move' | null): Promise<Sent> => {
  const stack = stackOf(sim);
  const top = stack.at(-1);
  const body = { move: top?.move ?? 'next', depth: stack.length || 1 };

  if (stale === 'depth') {
    body.depth += 1;
  }

  if (stale === 'move') {
    body.move = UNDO_MOVES[(UNDO_MOVES.indexOf(body.move) + 1) % UNDO_MOVES.length];
  }

  // The game checks in this order: nothing to undo, a step that is not the one confirmed, a paused game
  const refusal = refusalOf({ hasUndo: top !== undefined, isStale: stale !== null, isPaused: !!state.table?.paused });
  const disabledBefore = top?.move === 'disable' ? await disabledCount(sim) : null;
  const nowMs = sim.now();
  const res = await sim.send('/host/game/undo', body);

  if (res.ok && disabledBefore !== null && (await disabledCount(sim)) !== disabledBefore - 1) {
    throw new Error('the undo of a disable did not give the song back to the list of playable songs');
  }

  if (refusal) {
    const text = await res.clone().text();

    if (!res.ok && !text.includes(refusal)) {
      throw new Error(`the undo was refused with ${text}, not ${refusal}`);
    }

    if (!res.ok) {
      undoCounts.refused[refusal] += 1;
    }

    return { res, expect: 'refused' };
  }

  return {
    res,
    expect: 'ok',
    changes: (before, after) => {
      if (!top) {
        return;
      }

      undoRestores(top, nowMs)(before, after);
      undoCounts.undone[top.move] += 1;
    },
  };
};

/**
 * "Cofnij ruch": a plain undo, an undo of another step than the one on top (a phone or the timer moved on since the host
 * asked), or one sent when nothing can be undone or the game is paused. Every refusal changes nothing.
 */
const undoMove = fc.constantFrom<'depth' | 'move' | null>(null, null, null, null, 'depth', 'move').map((stale) =>
  move(`undo${stale ? `(stale ${stale})` : ''}`, async (sim, state) =>
    // An ended game waits for "play again" (`undoTheEnd` takes its end back on purpose)
    state.phase === 'ended' && !stale ? null : sendUndo(sim, state, stale),
  ),
);

/**
 * The host takes the end of a game back and ends it again: the undo gives the game as it was before the last "Następny",
 * and the same "Następny" ends it the same way (the same ranking).
 */
export const undoTheEnd: SimCommand = {
  check: () => true,
  run: async (model, sim) => {
    const ended = await sim.game();

    if (ended.phase !== 'ended' || stackOf(sim).at(-1)?.move !== 'next') {
      return;
    }

    await move('undo', (s, state) => sendUndo(s, state, null)).run(model, sim);
    await move('next(again)', async (s) => ({
      res: await s.send('/host/game/next'),
      expect: 'ok',
      changes: (_before, after) => {
        if (after.phase !== 'ended' || !isDeepStrictEqual(after.result, ended.result)) {
          throw new Error(
            `the game ended again with ${JSON.stringify(after.result)}, not ${JSON.stringify(ended.result)}`,
          );
        }

        if (!isDeepStrictEqual(after.players, ended.players)) {
          throw new Error('the players differ after the end again');
        }

        undoCounts.endedAgain += 1;
      },
    })).run(model, sim);
  },
  toString: () => 'undoTheEnd',
};

/**
 * Any other move, then an undo of it when it made a step (and did not end the game): the one way to undo every kind of move that the game can
 * undo, as often as that move is driven.
 */
export const undoAfter = (command: SimCommand): SimCommand => ({
  check: () => true,
  run: async (model, sim) => {
    const top = stackOf(sim).at(-1);
    await command.run(model, sim);
    const now = stackOf(sim).at(-1);

    // A game that this move ended stays ended: "play again" needs ended games (a plain undo may still take the end back)
    if (now && now !== top && (await sim.game()).phase !== 'ended') {
      await move('undo', (s, state) => sendUndo(s, state, null)).run(model, sim);
    }
  },
  toString: () => `${command}+undo`,
});

export const withUndo = (moves: fc.Arbitrary<SimCommand>[], undone: number): fc.Arbitrary<SimCommand>[] =>
  moves.map((slot) =>
    fc.oneof({ arbitrary: slot, weight: 10 - undone }, { arbitrary: slot.map(undoAfter), weight: undone }),
  );

export const undoMoves: fc.Arbitrary<SimCommand>[] = [fc.oneof(undoMove, fc.constant(undoTheEnd))];
