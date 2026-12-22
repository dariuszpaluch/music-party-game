import type { CSSProperties, ReactNode } from 'react';

import { DICTIONARY, type Lang } from '../shared/i18n';
import { Button, type ButtonProps } from './Button';
import { Icon } from './Icon';
import styles from './NextButton.module.css';

/** `locked`: before the reveal, or while the host still decides (`note` says why). `waiting`: the host's token verdict. */
export type NextState = 'locked' | 'waiting' | 'counting' | 'ready';

export type NextButtonProps = Omit<ButtonProps, 'variant' | 'sub' | 'icon' | 'iconRight' | 'children'> & {
  state: NextState;
  children: ReactNode;
  note?: ReactNode;
  /** Left while `counting`; only a screen reader gets them. */
  seconds?: number;
  /** How much of the countdown has passed while `counting`, 0 to 1. */
  fill?: number;
  lang?: Lang;
};

/** `locked` and `waiting` are disabled (pass `disabled` to override `waiting`). */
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

  if (state === 'locked') {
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
  }

  return (
    <Button
      {...rest}
      variant="primary"
      className={[styles.next, state === 'counting' && styles.counting, className].filter(Boolean).join(' ')}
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
          <span className={styles.hint} data-testid="next-countdown">
            {t.nextIn(seconds)}
          </span>
        )}
      </span>
    </Button>
  );
};
