import type { ReactNode } from 'react';

import type { ClockView } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { useCountdown } from '../shared/useCountdown';
import { TimerRing } from '../ui/TimerRing';
import styles from './PhoneGame.module.css';

const MS_PER_S = 1_000;

/**
 * The time left on the clock of my turn: the label and a 52 px ring with the seconds in it (docs/mockups/Phone-Turn.dc.html).
 * The gap pick (yellow) and the title step (blue) have the same ring with their own words.
 * @param props - Texts and the clock.
 * @returns the timer row.
 */
export const TurnClock = ({ t, clock }: { t: Dictionary; clock: ClockView }): ReactNode => {
  const left = useCountdown(clock);
  const title = clock.name === 'title';
  const seconds = Math.round(clock.durationMs / MS_PER_S);
  return (
    <div
      className={styles.clock}
      role="group"
      aria-label={title ? t.titleTimeLabel(seconds) : t.gapPickTimeLabel(seconds)}
      data-testid={title ? 'title-clock' : 'gap-clock'}
      data-frozen={clock.frozen}
    >
      <span className={styles.clockLabel}>{title ? t.titleTime : t.gapPickTime}</span>
      <TimerRing
        size="sm"
        tone={title ? 'title' : 'turn'}
        leftMs={left}
        totalMs={clock.durationMs}
        data-testid={title ? 'title-clock-seconds' : 'gap-clock-seconds'}
      />
    </div>
  );
};
