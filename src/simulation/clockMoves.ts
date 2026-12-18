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

type Case = 'empty' | 'selected' | 'ask' | 'titleSame' | 'titleOther';

const gapStep = (action: 'select' | 'pick', gapOf: (state: GameState, count: number) => number) =>
  move(
    action,
    async (sim, state) => {
      const gap = gapOf(state, activeTimeline(state).length + 1);

      if (!canSendAs(sim, activeId(state), action) || !mayChooseGap(state, gap)) {
        return null;
      }

      const res = await sendGap(sim, state, action, { gap });

      return { res, expect: 'ok', changes: gapChange(action, gap) } satisfies Sent;
    },
    true,
  );

const picked = (state: GameState): number => state.table?.turn.gap ?? 0;

const clockCase = (kind: Case): SimCommand => ({
  check: () => true,
  run: async (model, sim) => {
    const parts = {
      empty: [],
      selected: [gapStep('select', (_state, count) => count - 1)],
      ask: [gapStep('pick', (_state, count) => count - 1)],
      titleSame: [gapStep('pick', (_state, count) => count - 1), answerAsk(true, false, true)],
      titleOther: [
        gapStep('pick', (_state, count) => count - 1),
        answerAsk(true, false, true),
        gapStep('select', (state) => (picked(state) + 1) % 2),
      ],
    }[kind];
    await toGuessing.run(model, sim);
    const { phase, table } = await latestGame(sim);

    if (phase !== 'playing' || table?.paused || table?.turn.step !== 'guessing') {
      return;
    }

    for (const part of [...parts, clockRuns]) {
      await part.run(model, sim);
    }
  },
  toString: () => `clockCase(${kind})`,
});

/** A rare move (`tokenMoves.ts`): each case plays turns first. */
export const clockCaseMove: fc.Arbitrary<SimCommand> = fc
  .constantFrom<Case>('empty', 'selected', 'ask', 'titleSame', 'titleOther', 'titleOther')
  .map(clockCase);
