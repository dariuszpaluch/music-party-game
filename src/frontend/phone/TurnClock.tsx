import type { ReactNode } from 'react';

import type { ClockView } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { secondsLeft, useCountdown } from '../shared/useCountdown';
import styles from './PhoneGame.module.css';

const MS_PER_S = 1_000;

/**
 * The time left on the clock of my turn: a bar that empties and the seconds (docs/mockups/Phone-Turn.dc.html). The gap
 * pick and the title step have the same bar with their own words.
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
      role="timer"
      aria-label={title ? t.titleTimeLabel(seconds) : t.gapPickTimeLabel(seconds)}
      data-testid={title ? 'title-clock' : 'gap-clock'}
      data-frozen={clock.frozen}
    >
      <span className={styles.clockLabel}>{title ? t.titleTime : t.gapPickTime}</span>
      <span className={styles.clockBar}>
        <span style={{ transform: `scaleX(${Math.min(1, left / clock.durationMs)})` }} />
      </span>
      <span className={styles.clockSeconds} data-testid={title ? 'title-clock-seconds' : 'gap-clock-seconds'}>
        {secondsLeft(left)} s
      </span>
    </div>
  );
};
