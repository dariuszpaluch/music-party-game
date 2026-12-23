import type { ReactNode } from 'react';

import type { AnswerMode, ClockView, StealWindow } from '../../../../shared/game';
import type { HostStep } from './HostPlayPanel';
import { HostStepTile } from './HostStepTile';
import { TurnClock, type ClockKind } from './TurnClock';

const CLOCK_KINDS: Partial<Record<ClockView['name'], ClockKind>> = {
  answerStep: 'answerStep',
  selection: 'selection',
  ask: 'ask',
};

/** The song part of the Turn: the clock of the step. `hostStep` is set only in a Phoneless player's Turn. */
export const TurnSong = ({
  hostStep,
  clock,
  steal,
  answerMode,
  size,
}: {
  hostStep: HostStep | undefined;
  clock: ClockView | null;
  steal: StealWindow | null;
  answerMode: AnswerMode;
  size: 'md' | 'lg';
}): ReactNode => {
  if (hostStep === 'place' || hostStep === 'answerStep') {
    return <HostStepTile step={hostStep} clock={clock && clock.name !== 'thiefSelection' ? clock : null} />;
  }

  if (clock?.name === 'thiefSelection' && steal) {
    return <TurnClock kind="thief" clock={clock} stealWindow={steal} size={size} />;
  }

  if (steal) {
    return <TurnClock kind="steal" clock={steal} size={size} />;
  }

  const kind = clock && CLOCK_KINDS[clock.name];

  return clock && kind && <TurnClock kind={kind} clock={clock} size={size} answerMode={answerMode} />;
};
