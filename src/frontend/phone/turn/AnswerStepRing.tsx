import type { ReactNode } from 'react';

import type { ClockView } from '../../../shared/game';
import { useCountdown } from '../../shared/useCountdown';
import { ClockRing } from '../../ui/ClockRing';

export const AnswerStepRing = ({ clock }: { clock: ClockView }): ReactNode => (
  <ClockRing
    size="sm"
    tone="title"
    leftMs={useCountdown(clock)}
    totalMs={clock.durationMs}
    data-testid="answer-step-clock"
    data-frozen={clock.frozen}
  />
);
