// The moves for the gap-pick clock and the title clock that random moves seldom reach: a gap that is selected (and
// another one after "Wróć" in the title step) when the clock runs out. The rules are in `clockRuleHolds` (`turnMoves.ts`).
import fc from 'fast-check';

import type { GameState } from '../server/game/state';
import { latestGame, move, type Sent, type SimCommand } from './harness';
import { activeTimeline, canSendAs, activeId, clockRuns, gapChange, mayChooseGap, sendGap } from './turnMoves';

/** What is on the phone of the active player when the clock runs out. */
type Case = 'empty' | 'selected' | 'titleSame' | 'titleOther';

/**
 * The active player taps a gap, or confirms it. Nothing is sent when the move is not possible (the host has no tap for a
 * player without a phone).
 * @param action - `select` (a tap) or `pick` ("Zatwierdź miejsce").
 * @param gapOf - Which gap: a number of the gaps that the timeline has.
 */
const gapStep = (action: 'select' | 'pick', gapOf: (state: GameState, count: number) => number) =>
  move(
    action,
    async (sim, state) => {
      const gap = gapOf(state, activeTimeline(state).length + 1);
      if (!canSendAs(sim, activeId(state), action) || !mayChooseGap(state, gap)) return null;
      const res = await sendGap(sim, state, action, { gap });
      return { res, expect: 'ok', changes: gapChange(action, gap) } satisfies Sent;
      // Quick: the clock that runs out right after is the full check
    },
    true,
  );

/** The gap that is picked now, or the first one. */
const picked = (state: GameState): number => state.table?.turn.gap ?? 0;

/**
 * In a turn that guesses the phone gets the case, and the clock runs out. Each part is nothing when its turn is not
 * there, so the move is valid on every state.
 * @param kind - What is on the phone.
 */
const clockCase = (kind: Case): SimCommand => ({
  check: () => true,
  run: async (model, sim) => {
    const parts = {
      empty: [],
      selected: [gapStep('select', (_state, count) => count - 1)],
      titleSame: [gapStep('pick', (_state, count) => count - 1)],
      // The pick is the last gap, then "Wróć" and a tap on the first one
      titleOther: [
        gapStep('pick', (_state, count) => count - 1),
        gapStep('select', (state) => (picked(state) + 1) % 2),
      ],
    }[kind];
    // Not a turn that guesses: nothing is sent (fair steps to get there would cost more than the check)
    if ((await latestGame(sim)).table?.turn.step !== 'guessing') return;
    for (const part of [...parts, clockRuns]) await part.run(model, sim);
  },
  toString: () => `clockCase(${kind})`,
});

/** A clock runs out with a case on the phone. It is one of the rare moves (`tokenMoves.ts`): each case plays turns first. */
export const clockCaseMove: fc.Arbitrary<SimCommand> = fc
  .constantFrom<Case>('empty', 'selected', 'titleSame', 'titleOther', 'titleOther')
  .map(clockCase);
