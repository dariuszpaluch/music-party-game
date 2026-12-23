import type { ReactNode } from 'react';

import type { TurnView } from '../../shared/game';
import { secondsLeft, useCountdown } from '../shared/useCountdown';
import { NextButton, type NextState } from '../ui/NextButton';
import { useHostControls } from './hostControls';
import { nextLabelOf, type NextInput } from './nextLabel';

const nextStateOf = (turn: TurnView): NextState => {
  if (turn.step !== 'revealed') {
    return 'locked';
  }

  if (turn.clock) {
    return 'counting';
  }

  return turn.reveal.answer?.verdict === 'pending' ? 'waiting' : 'ready';
};

/** The host's "Następny", on the TV and in the Host sheet of the Phone host. Locked before the reveal. */
export const HostNextButton = ({
  view,
  disabled,
  onClick,
}: {
  view: NextInput;
  disabled: boolean;
  onClick: () => void;
}): ReactNode => {
  const { t } = useHostControls();
  const { turn } = view.table;
  const autoAdvance = turn.step === 'revealed' ? turn.clock : null;
  const autoAdvanceLeft = useCountdown(autoAdvance);

  return (
    <NextButton
      lang={t.lang}
      state={nextStateOf(turn)}
      seconds={secondsLeft(autoAdvanceLeft)}
      fill={autoAdvance ? 1 - Math.min(1, autoAdvanceLeft / autoAdvance.durationMs) : 0}
      data-testid="next-turn"
      disabled={turn.step !== 'revealed' || disabled}
      onClick={onClick}
    >
      {nextLabelOf(t, view)}
    </NextButton>
  );
};
