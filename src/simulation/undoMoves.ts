import fc from 'fast-check';
import { isDeepStrictEqual } from 'util';

import type { GameState } from '../server/game/state';
import { MOVES } from '../shared/game';
import { switchedOffCount, move, queueIds, type Sent, type Sim, type SimCommand } from './harness';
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

/** Also without the cover: it can load again after the undo. */
const withoutDeadlines = (state: GameState, loaded: number): unknown => ({
  ...state,
  undo: [],
  table: state.table && {
    ...state.table,
    deck: state.table.deck.slice(0, loaded),
    upcoming: [],
    queue: queueIds(state.table),
    paused: false,
    turn: {
      ...state.table.turn,
      clock: null,
      ...(state.table.turn.step === 'stealing' && { stealWindow: null }),
      ...(state.table.turn.step === 'revealed' && { cover: null }),
    },
  },
});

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

    if (was.step !== 'stealing' || turn.step !== 'stealing') {
      return;
    }

    const { ms } = was.stealWindow;
    const window = was.thief?.selecting ? was.stealWindow : { endsAt: nowMs + ms, leftMs: null, ms };

    if (!isDeepStrictEqual(turn.stealWindow, window)) {
      throw new Error(`the steal window is ${JSON.stringify(turn.stealWindow)}, not ${JSON.stringify(window)}`);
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
    body.move = MOVES[(MOVES.indexOf(body.move) + 1) % MOVES.length];
  }

  const refusal = refusalOf({ hasUndo: top !== undefined, isStale: stale !== null, isPaused: !!state.table?.paused });
  const switchedOffBefore = top?.move === 'omit-song' ? await switchedOffCount(sim) : null;
  const nowMs = sim.now();
  const res = await sim.send('/host/game/undo', body);

  if (res.ok && switchedOffBefore !== null && (await switchedOffCount(sim)) !== switchedOffBefore - 1) {
    throw new Error('the undo of an Omit song did not give the song back to the list of playable songs');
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

const undoMove = fc
  .constantFrom<'depth' | 'move' | null>(null, null, null, null, 'depth', 'move')
  .map((stale) =>
    move(`undo${stale ? `(stale ${stale})` : ''}`, async (sim, state) =>
      state.phase === 'ended' && !stale ? null : sendUndo(sim, state, stale),
    ),
  );

/** The same "Następny" ends the game the same way again, with the same ranking. */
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

/** Undoes the move when it made a step. A game that the move ended stays ended: End game needs ended games. */
export const undoAfter = (command: SimCommand): SimCommand => ({
  check: () => true,
  run: async (model, sim) => {
    const top = stackOf(sim).at(-1);
    await command.run(model, sim);
    const now = stackOf(sim).at(-1);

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
