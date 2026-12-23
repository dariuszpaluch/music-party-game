import type { ReactNode } from 'react';

import type { ClockView } from '../../../shared/game';
import { useCountdown } from '../../shared/useCountdown';
import { ClockRing } from '../../ui/ClockRing';

export const SelectionRing = ({ clock }: { clock: ClockView }): ReactNode => (
  <ClockRing
    size="sm"
    leftMs={useCountdown(clock)}
    totalMs={clock.durationMs}
    data-testid="selection-clock"
    data-frozen={clock.frozen}
  />
);
