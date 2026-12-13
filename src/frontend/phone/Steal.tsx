import type { ReactNode } from 'react';

import type { StealWindow } from '../../shared/game';
import type { Dictionary } from '../shared/i18n';
import { secondsLeft, useCountdown, type Running } from '../shared/useCountdown';
import { TimerRing } from '../ui/TimerRing';
import styles from './Steal.module.css';

/**
 * The lime countdown ring (52 px) of the steal window, or of the clock of the thief.
 * @param props - The clock to show.
 * @returns the ring.
 */
export const Ring = ({ steal }: { steal: Running & { durationMs: number } }): ReactNode => {
  const left = useCountdown(steal);
  return <TimerRing size="sm" tone="steal" leftMs={left} totalMs={steal.durationMs} data-testid="steal-ring" />;
};

/**
 * What the active player sees while the others may steal.
 * @param props - Texts and the steal window.
 * @returns the banner.
 */
export const StealOthersBanner = ({ t, steal }: { t: Dictionary; steal: StealWindow }): ReactNode => {
  const left = useCountdown(steal);
  return (
    <div className={styles.banner} data-testid="steal-others">
      <Ring steal={steal} />
      <div className={styles.bannerText}>
        <h1 className={styles.bannerTitle}>{t.stealOthers(secondsLeft(left))}</h1>
        <span className={styles.lead}>{t.stealOthersLead}</span>
      </div>
    </div>
  );
};
