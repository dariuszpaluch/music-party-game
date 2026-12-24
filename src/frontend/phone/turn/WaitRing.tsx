import type { CSSProperties, ReactNode } from 'react';

import type { ClockView } from '../../../shared/game';
import { useCountdown } from '../../shared/useCountdown';
import { ClockRing } from '../../ui/ClockRing';

export const WaitRing = ({ clock, color }: { clock: ClockView; color: string }): ReactNode => (
  <ClockRing
    size="md"
    leftMs={useCountdown(clock)}
    totalMs={clock.durationMs}
    style={{ '--tone': color } as CSSProperties}
  />
);
