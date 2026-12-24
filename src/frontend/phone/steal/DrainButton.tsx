import { Fragment, type ReactNode } from 'react';

import { STEAL_COST, type StealWindow } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { useClockMotion, useCountdown } from '../../shared/useCountdown';
import { Tokens } from '../../ui/Tokens';
import styles from './StealOffer.module.css';

export const DrainButton = ({
  t,
  steal,
  disabled,
  onClick,
}: {
  t: Dictionary;
  steal: StealWindow;
  disabled: boolean;
  onClick: () => void;
}): ReactNode => {
  const motion = useClockMotion(steal);
  const seconds = useCountdown(steal);

  return (
    <button
      type="button"
      className={styles.button}
      style={motion.style}
      aria-label={t.stealButtonLabel(seconds)}
      data-testid="steal-button"
      disabled={disabled}
      onClick={onClick}
    >
      <Fragment key={motion.key}>
        <span className={styles.drain} aria-hidden="true" />
        <span className={styles.glow} aria-hidden="true" />
      </Fragment>
      <span className={styles.label} aria-hidden="true">
        <span className={styles.word}>{t.stealButton}</span>
        <span className={styles.cost}>
          <Tokens count={STEAL_COST} max={STEAL_COST} size="sm" lang={t.lang} />
          {t.stealCost}
        </span>
      </span>
      <span className={styles.seconds} aria-hidden="true" data-testid="steal-seconds">
        {seconds}
        <span className={styles.unit}>&nbsp;s</span>
      </span>
    </button>
  );
};
