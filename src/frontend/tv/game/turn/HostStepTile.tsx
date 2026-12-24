import type { ReactNode } from 'react';

import { useCountdown, type TimedClock } from '../../../shared/useCountdown';
import { Icon } from '../../../ui/Icon';
import { useTvText } from '../../tvLang';
import type { HostStep } from './HostPlayPanel';
import { testIdOf } from './TurnClock';
import styles from './TurnClock.module.css';

export const HostStepTile = ({
  step,
  clock,
}: {
  step: Exclude<HostStep, 'steal'>;
  clock: TimedClock | null;
}): ReactNode => {
  const t = useTvText();
  const seconds = useCountdown(clock);
  const kind = step === 'place' ? 'selection' : 'answerStep';

  return (
    <div
      className={styles.tile}
      data-testid={clock ? `${testIdOf(kind)}-countdown` : undefined}
      data-frozen={clock?.frozen}
    >
      <span className={styles.q} aria-hidden="true">
        ?
      </span>
      <span className={styles.tileText}>
        <b data-testid="host-step">{t.hostStepCall[step]}</b>
        {t.songPlays}
        {clock && (
          <span className={styles.tileClock}>
            <Icon name="clock" size={16} strokeWidth={2.2} />
            {t.hostClockLine[step]} · <span data-testid={`${testIdOf(kind)}-seconds`}>{seconds}</span> s
          </span>
        )}
      </span>
    </div>
  );
};
