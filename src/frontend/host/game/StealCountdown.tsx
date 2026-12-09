import type { ReactNode } from 'react';

import type { StealWindow } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { secondsLeft, useCountdown } from '../../shared/useCountdown';
import styles from './StealCountdown.module.css';

const t = DICTIONARY.pl;
const RING_SIZE = 128;
const RING_STROKE = 10;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * The steal call and the countdown ring on the TV (docs/mockups/Main.dc.html).
 * @param props - The steal window of the turn.
 * @returns the text and the ring.
 */
export const StealCountdown = ({ steal }: { steal: StealWindow }): ReactNode => {
  const left = useCountdown(steal);
  const seconds = secondsLeft(left);
  return (
    <div className={styles.steal} data-testid="steal-countdown" data-frozen={steal.frozen}>
      <div className={styles.text}>
        <span className={styles.call}>{t.stealTv}</span>
        <span className={styles.lead}>{t.stealTvLead}</span>
      </div>
      <div className={styles.ring}>
        <svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`} aria-hidden="true">
          <circle cx="64" cy="64" r={RING_RADIUS} className={styles.track} strokeWidth={RING_STROKE} />
          <circle
            cx="64"
            cy="64"
            r={RING_RADIUS}
            className={styles.arc}
            strokeWidth={RING_STROKE}
            strokeDasharray={RING_LENGTH}
            strokeDashoffset={RING_LENGTH * (1 - Math.min(1, left / steal.durationMs))}
            transform="rotate(-90 64 64)"
          />
        </svg>
        <div className={styles.number}>
          <span className={styles.seconds} data-testid="steal-seconds">
            {seconds}
          </span>
          <span className={styles.unit}>{t.secondsUnit(seconds)}</span>
        </div>
      </div>
    </div>
  );
};
