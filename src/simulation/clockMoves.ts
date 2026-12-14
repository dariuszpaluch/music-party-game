// The moves for the gap-pick clock, the ask clock and the title clock that random moves seldom reach: a gap that is
// selected (and another one after "Wróć" in the title step) when the clock runs out. The rules are in `clockRuleHolds` (`turnMoves.ts`).
import fc from 'fast-check';

import type { GameState } from '../server/game/state';
import { toGuessing } from './endMoves';
import { latestGame, move, type Sent, type SimCommand } from './harness';
import {
  activeTimeline,
  answerAsk,
  canSendAs,
  activeId,
  clockRuns,
  gapChange,
  mayChooseGap,
  sendGap,
} from './turnMoves';

/** What is on the phone of the active player when the clock runs out. */
type Case = 'empty' | 'selected' | 'ask' | 'titleSame' | 'titleOther';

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
      ask: [gapStep('pick', (_state, count) => count - 1)],
      // A phone says TAK first (a seat without a phone is in the title step at once)
      titleSame: [gapStep('pick', (_state, count) => count - 1), answerAsk(true, false, true)],
      // The pick is the last gap, then TAK, "Wróć" and a tap on the first one
      titleOther: [
        gapStep('pick', (_state, count) => count - 1),
        answerAsk(true, false, true),
        gapStep('select', (state) => (picked(state) + 1) % 2),
      ],
    }[kind];
    // Fair steps bring the turn to the guessing: the ask step made these cases too rare for random moves
    await toGuessing.run(model, sim);
    const { phase, table } = await latestGame(sim);
    if (phase !== 'playing' || table?.paused || table?.turn.step !== 'guessing') return;
    for (const part of [...parts, clockRuns]) await part.run(model, sim);
  },
  toString: () => `clockCase(${kind})`,
});

/** A clock runs out with a case on the phone. It is one of the rare moves (`tokenMoves.ts`): each case plays turns first. */
export const clockCaseMove: fc.Arbitrary<SimCommand> = fc
  .constantFrom<Case>('empty', 'selected', 'ask', 'titleSame', 'titleOther', 'titleOther')
  .map(clockCase);
