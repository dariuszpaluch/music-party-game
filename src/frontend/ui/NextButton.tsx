import type { CSSProperties, ReactNode } from 'react';

import { DICTIONARY, type Lang } from '../shared/i18n';
import { Button, type ButtonProps } from './Button';
import { Icon } from './Icon';
import styles from './NextButton.module.css';

/**
 * - `locked`: grey, before the reveal or while the host still decides (`note` says why).
 * - `waiting`: "czeka na decyzję" (the host's token verdict).
 * - `counting`: goes on by itself: fills up and counts down.
 * - `ready`: a click starts the next player's turn.
 */
export type NextState = 'locked' | 'waiting' | 'counting' | 'ready';

export type NextButtonProps = Omit<ButtonProps, 'variant' | 'sub' | 'icon' | 'iconRight' | 'children'> & {
  state: NextState;
  /** The label: "Następny: Ola", "Pokaż wyniki", or the locked "Następny po odsłonie". */
  children: ReactNode;
  /** Why it is locked, as a second line. */
  note?: ReactNode;
  /** Seconds left while `counting`. */
  seconds?: number;
  /** How much of the countdown has passed while `counting` (0 to 1): the button fills from the left. */
  fill?: number;
  /** Language of the "czeka na decyzję" and "za N s" texts (the TV is Polish). */
  lang?: Lang;
};

/**
 * The host's "next player" button (canvas `UI-NextButton`, `DS-NextButton`), the same on every TV screen. Native
 * button props pass through; `locked` and `waiting` are disabled (pass `disabled` to override `waiting`).
 * @param props - State, label, the lock note, the countdown and native button props.
 * @returns the `<button>`.
 */
export const NextButton = ({
  state,
  children,
  note,
  seconds = 0,
  fill = 0,
  lang = 'pl',
  className,
  style,
  disabled = state === 'waiting',
  ...rest
}: NextButtonProps): ReactNode => {
  const t = DICTIONARY[lang];
  if (state === 'locked')
    return (
      <Button
        {...rest}
        variant="primary"
        className={className}
        style={style}
        sub={note}
        iconRight={note ? undefined : 'chevron-right'}
        disabled
      >
        {children}
      </Button>
    );
  return (
    <Button
      {...rest}
      variant="primary"
      className={[styles.next, className].filter(Boolean).join(' ')}
      style={{ ...style, '--fill': state === 'counting' ? Math.max(0, Math.min(1, fill)) : 0 } as CSSProperties}
      iconRight="chevron-right"
      disabled={disabled}
    >
      <span className={styles.label}>
        {children}
        {state === 'waiting' && (
          <span className={styles.pill}>
            <Icon name="clock" size={14} strokeWidth={2.4} />
            {t.nextWaiting}
          </span>
        )}
        {state === 'counting' && (
          <span className={styles.pill} data-testid="next-countdown">
            {t.nextIn(seconds)}
          </span>
        )}
      </span>
    </Button>
  );
};
