import type { ReactNode } from 'react';

import type { ClockView } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { secondsLeft, useCountdown } from '../../shared/useCountdown';
import { ClockRing } from '../../ui/ClockRing';

export const AskRing = ({ t, clock }: { t: Dictionary; clock: ClockView }): ReactNode => {
  const left = useCountdown(clock);

  return (
    <ClockRing
      size="sm"
      leftMs={left}
      totalMs={clock.durationMs}
      aria-label={t.askStepClock(secondsLeft(left))}
      data-testid="ask-clock"
      data-frozen={clock.frozen}
    />
  );
};
