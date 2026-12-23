import type { ReactNode } from 'react';

import type { TurnView } from '../../shared/game';
import { secondsLeft, useCountdown } from '../shared/useCountdown';
import { NextButton, type NextState } from '../ui/NextButton';
import { useHostControls } from './hostControls';
import { nextLabelOf, type NextInput } from './nextLabel';

const nextStateOf = ({ reveal, clock }: TurnView): NextState => {
  if (!reveal) {
    return 'locked';
  }

  if (clock?.name === 'autoAdvance') {
    return 'counting';
  }

  return reveal.answer?.verdict === 'pending' ? 'waiting' : 'ready';
};

/** The host's "Następny", on the TV and in the Host sheet of the Phone host. Locked before the reveal and while paused. */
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
  const { turn, paused } = view.table;
  const autoAdvance = turn.clock?.name === 'autoAdvance' ? turn.clock : null;
  const autoAdvanceLeft = useCountdown(autoAdvance);

  return (
    <NextButton
      lang={t.lang}
      state={nextStateOf(turn)}
      seconds={secondsLeft(autoAdvanceLeft)}
      fill={autoAdvance ? 1 - Math.min(1, autoAdvanceLeft / autoAdvance.durationMs) : 0}
      data-testid="next-turn"
      disabled={!turn.reveal || disabled || paused}
      onClick={onClick}
    >
      {nextLabelOf(t, view)}
    </NextButton>
  );
};
