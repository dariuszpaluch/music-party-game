import type { ComponentProps, CSSProperties, ReactNode } from 'react';

import { shareOf, useClockMotion, useCountdown, type TimedClock } from '../shared/useCountdown';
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
  clock: TimedClock;
  /** The name for a screen reader. Without it: the seconds and the unit. */
  label?: (seconds: number) => string;
  tone?: ClockTone;
  size?: ClockRingSize;
};

export const ClockRing = ({
  clock,
  label = (seconds) => `${seconds} s`,
  tone = 'turn',
  size = 'lg',
  className,
  ...rest
}: ClockRingProps): ReactNode => {
  const { box, radius, track, lit } = SIZES[size];
  const length = 2 * Math.PI * radius;
  const motion = useClockMotion(clock);
  const seconds = useCountdown(clock);
  const center = box / 2;

  return (
    <div {...rest} className={[styles.ring, styles[size], styles[tone], className].filter(Boolean).join(' ')}>
      <svg viewBox={`0 0 ${box} ${box}`} aria-hidden="true">
        <circle cx={center} cy={center} r={radius} className={styles.track} strokeWidth={track} />
        <circle
          key={motion.key}
          cx={center}
          cy={center}
          r={radius}
          className={styles.arc}
          strokeWidth={lit}
          strokeDasharray={length}
          strokeDashoffset={length * (1 - shareOf(seconds, clock))}
          style={{ ...motion.style, '--length': length } as CSSProperties}
          transform={`rotate(-90 ${center} ${center})`}
        />
      </svg>
      <span className={styles.seconds} role="timer" aria-label={label(seconds)}>
        <SlideDigits value={seconds} />
      </span>
    </div>
  );
};
