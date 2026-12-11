import type { ReactNode } from 'react';

import { DICTIONARY } from '../../shared/i18n';
import { secondsLeft, useCountdown, type Running } from '../../shared/useCountdown';
import { SlideDigits } from '../../ui/SlideDigits';
import styles from './Countdown.module.css';

const t = DICTIONARY.pl;
const RING_SIZE = 128;
const RING_STROKE = 10;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * A clock of the turn on the TV: its call, a line under it and the countdown ring (docs/mockups/Main.dc.html).
 * @param props - The clock (the steal window, the gap pick or the title step), `kind` for the colour and the test ids, and the texts.
 * @returns the text and the ring.
 */
export const Countdown = ({
  countdown,
  kind,
  call,
  lead,
}: {
  countdown: Running & { durationMs: number };
  kind: 'steal' | 'pick' | 'title' | 'thief';
  call: string;
  lead: string;
}): ReactNode => {
  const left = useCountdown(countdown);
  const seconds = secondsLeft(left);
  return (
    <div className={styles.countdown} data-testid={`${kind}-countdown`} data-kind={kind} data-frozen={countdown.frozen}>
      <div className={styles.text}>
        <span className={styles.call}>{call}</span>
        <span className={styles.lead}>{lead}</span>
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
            strokeDashoffset={RING_LENGTH * (1 - Math.min(1, left / countdown.durationMs))}
            transform="rotate(-90 64 64)"
          />
        </svg>
        <div className={styles.number}>
          <span className={styles.seconds} data-testid={`${kind}-seconds`}>
            <SlideDigits value={seconds} />
          </span>
          <span className={styles.unit}>{t.secondsUnit(seconds)}</span>
        </div>
      </div>
    </div>
  );
};
