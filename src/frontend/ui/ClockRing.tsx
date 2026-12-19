import type { ComponentProps, ReactNode } from 'react';

import { secondsLeft } from '../shared/useCountdown';
import styles from './ClockRing.module.css';
import { SlideDigits } from './SlideDigits';

const SIZES = {
  sm: { box: 60, radius: 27, track: 3, lit: 4 },
  md: { box: 128, radius: 56, track: 10, lit: 8 },
  lg: { box: 140, radius: 66, track: 6, lit: 8 },
} as const;

export type ClockRingSize = keyof typeof SIZES;

export type ClockTone = 'turn' | 'title' | 'steal' | 'miss';

export type ClockRingProps = Omit<ComponentProps<'div'>, 'children'> & {
  leftMs: number;
  totalMs: number;
  tone?: ClockTone;
  size?: ClockRingSize;
};

export const ClockRing = ({
  leftMs,
  totalMs,
  tone = 'turn',
  size = 'lg',
  className,
  ...rest
}: ClockRingProps): ReactNode => {
  const { box, radius, track, lit } = SIZES[size];
  const length = 2 * Math.PI * radius;
  const left = Math.max(0, leftMs);
  const share = totalMs > 0 ? Math.min(1, left / totalMs) : 0;
  const seconds = secondsLeft(left);
  const center = box / 2;

  return (
    <div {...rest} className={[styles.ring, styles[size], styles[tone], className].filter(Boolean).join(' ')}>
      <svg viewBox={`0 0 ${box} ${box}`} aria-hidden="true">
        <circle cx={center} cy={center} r={radius} className={styles.track} strokeWidth={track} />
        <circle
          cx={center}
          cy={center}
          r={radius}
          className={styles.arc}
          strokeWidth={lit}
          strokeDasharray={length}
          strokeDashoffset={length * (1 - share)}
          transform={`rotate(-90 ${center} ${center})`}
        />
      </svg>
      <span className={styles.seconds} role="timer" aria-label={`${seconds} s`}>
        <SlideDigits value={seconds} />
      </span>
    </div>
  );
};
