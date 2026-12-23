import type { ReactNode } from 'react';

import type { ClockView } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { secondsLeft, useCountdown } from '../../shared/useCountdown';
import styles from './AnswerStepScreen.module.css';

export const BigSeconds = ({ t, clock }: { t: Dictionary; clock: ClockView }): ReactNode => {
  const seconds = secondsLeft(useCountdown(clock));

  return (
    <span className={styles.seconds} role="timer" aria-label={t.sayLeft(seconds)} data-testid="answer-step-clock">
      {seconds}
    </span>
  );
};
