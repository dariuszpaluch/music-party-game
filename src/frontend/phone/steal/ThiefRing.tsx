import type { ReactNode } from 'react';

import type { ClockView } from '../../../shared/game';
import { useCountdown } from '../../shared/useCountdown';
import { ClockRing } from '../../ui/ClockRing';

export const ThiefRing = ({
  clock,
}: {
  clock: Pick<ClockView, 'remainingMs' | 'frozen' | 'durationMs'>;
}): ReactNode => (
  <ClockRing size="sm" tone="steal" leftMs={useCountdown(clock)} totalMs={clock.durationMs} data-testid="steal-clock" />
);
