import type { ComponentProps, ReactNode } from 'react';

import { secondsLeft } from '../shared/useCountdown';
import { SlideDigits } from './SlideDigits';
import styles from './TimerRing.module.css';

/** The ring geometry per size: viewBox, radius, track and lit stroke widths (canvas `UI-TimerRing`). */
const SIZES = {
  sm: { box: 60, radius: 27, track: 3, lit: 4 },
  md: { box: 128, radius: 56, track: 10, lit: 8 },
  lg: { box: 140, radius: 66, track: 6, lit: 8 },
} as const;

/** sm 52 px (phone), md 128 px, lg 140 px (TV). */
export type TimerRingSize = keyof typeof SIZES;

/**
 * What the clock counts, which gives its colour: `turn` yellow (the gap pick, the reveal), `title` blue (the title
 * step), `steal` lime (the steal window and the thief's pick), `miss` red (only for a miss).
 */
export type TimerTone = 'turn' | 'title' | 'steal' | 'miss';

export type TimerRingProps = Omit<ComponentProps<'div'>, 'children'> & {
  /** Time left in ms, e.g. from `useCountdown`. */
  leftMs: number;
  /** The full time of the clock in ms. */
  totalMs: number;
  tone?: TimerTone;
  size?: TimerRingSize;
};

/**
 * The countdown (canvas `UI-TimerRing`, `DS-TimerRing`): a neon ring that empties and the whole seconds left in big
 * white digits that slide in. Native div props (`data-testid`, `className`) pass through.
 * @param props - Time left and full time in ms, tone, size and native div props.
 * @returns the ring.
 */
export const TimerRing = ({
  leftMs,
  totalMs,
  tone = 'turn',
  size = 'lg',
  className,
  ...rest
}: TimerRingProps): ReactNode => {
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
