import fc from 'fast-check';

import type { GameState } from '../server/game/state';
import { toPlacing } from './endMoves';
import { latestGame, move, type Sent, type SimCommand } from './harness';
import {
  activeTimeline,
  answerAsk,
  canSendAs,
  activeId,
  clockRuns,
  positionChange,
  mayChoosePosition,
  maySelect,
  sendPosition,
} from './turnMoves';

type Case = 'empty' | 'selection' | 'ask' | 'answerStepSame' | 'answerStepRefusedTap';

const positionStep = (action: 'select' | 'confirm', positionOf: (state: GameState, count: number) => number) =>
  move(
    action,
    async (sim, state) => {
      const position = positionOf(state, activeTimeline(state).length + 1);

      if (!canSendAs(sim, activeId(state), action) || !mayChoosePosition(state, position)) {
        return null;
      }

      const res = await sendPosition(sim, state, action, { position });

      return {
        res,
        expect: action === 'confirm' || maySelect(state, position) ? 'ok' : 'refused',
        changes: positionChange(action, position),
      } satisfies Sent;
    },
    true,
  );

const confirmed = (state: GameState): number => state.table?.turn.position ?? 0;

const clockCase = (kind: Case): SimCommand => ({
  check: () => true,
  run: async (model, sim) => {
    const parts = {
      empty: [],
      selection: [positionStep('select', (_state, count) => count - 1)],
      ask: [positionStep('confirm', (_state, count) => count - 1)],
      answerStepSame: [positionStep('confirm', (_state, count) => count - 1), answerAsk(true, false, true)],
      answerStepRefusedTap: [
        positionStep('confirm', (_state, count) => count - 1),
        answerAsk(true, false, true),
        positionStep('select', (state) => (confirmed(state) + 1) % 2),
      ],
    }[kind];
    await toPlacing.run(model, sim);
    const { phase, table } = await latestGame(sim);

    if (phase !== 'playing' || table?.paused || table?.turn.step !== 'placing') {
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
  .constantFrom<Case>('empty', 'selection', 'ask', 'answerStepSame', 'answerStepRefusedTap')
  .map(clockCase);
