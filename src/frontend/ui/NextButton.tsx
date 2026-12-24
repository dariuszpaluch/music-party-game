import type { CSSProperties, ReactNode } from 'react';

import { DICTIONARY, type Lang } from '../shared/i18n';
import { shareOf, useClockMotion, useCountdown, type TimedClock } from '../shared/useCountdown';
import { Button, type ButtonProps } from './Button';
import { Icon } from './Icon';
import styles from './NextButton.module.css';

/** `locked`: before the reveal, or while the host still decides (`note` says why). `waiting`: the host's token verdict. */
export type NextState = 'locked' | 'waiting' | 'counting' | 'ready';

export type NextButtonProps = Omit<ButtonProps, 'variant' | 'sub' | 'icon' | 'iconRight' | 'children'> & {
  state: NextState;
  children: ReactNode;
  note?: ReactNode;
  /** The clock of `counting`. Only a screen reader gets its seconds. */
  clock?: TimedClock | null;
  lang?: Lang;
};

const Fill = ({ clock }: { clock: TimedClock }): ReactNode => {
  const { key, style } = useClockMotion(clock);

  return <span key={key} className={styles.fill} style={style} aria-hidden="true" />;
};

/** `locked` and `waiting` are disabled (pass `disabled` to override `waiting`). */
export const NextButton = ({
  state,
  children,
  note,
  clock = null,
  lang = 'pl',
  className,
  style,
  disabled = state === 'waiting',
  ...rest
}: NextButtonProps): ReactNode => {
  const t = DICTIONARY[lang];
  const counted = state === 'counting' ? clock : null;
  const seconds = useCountdown(counted);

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
      style={{ ...style, '--fill': counted ? 1 - shareOf(seconds, counted) : 0 } as CSSProperties}
      iconRight="chevron-right"
      disabled={disabled}
    >
      {counted && <Fill clock={counted} />}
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
