import type { ReactNode } from 'react';

import type { AnswerMode, PlacingTurnView, StealingTurnView } from '../../../../shared/game';
import type { HostStep } from './HostPlayPanel';
import { HostStepTile } from './HostStepTile';
import { TurnClock } from './TurnClock';

/** The song part of the Turn: the clock of the step. `hostStep` is set only in a Phoneless player's Turn. */
export const TurnSong = ({
  hostStep,
  turn,
  answerMode,
  size,
}: {
  hostStep: HostStep | undefined;
  turn: PlacingTurnView | StealingTurnView;
  answerMode: AnswerMode;
  size: 'md' | 'lg';
}): ReactNode => {
  if (turn.step === 'stealing') {
    const { clock, steal } = turn;

    return clock ? (
      <TurnClock kind="thief" clock={clock} stealWindow={steal} size={size} />
    ) : (
      <TurnClock kind="steal" clock={steal} size={size} />
    );
  }

  const { clock } = turn;

  if (hostStep === 'place' || hostStep === 'answerStep') {
    return <HostStepTile step={hostStep} clock={clock} />;
  }

  return clock && <TurnClock kind={clock.name} clock={clock} size={size} answerMode={answerMode} />;
};
