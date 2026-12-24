import type { ReactNode } from 'react';

import type { PublicPlayer } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { positionBounds } from '../../shared/timeline';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { InfoScreen } from '../InfoScreen';
import styles from './StealDone.module.css';

export const StealDone = ({
  t,
  confirmedSelection,
  active,
}: {
  t: Dictionary;
  /** The position I sent, or null when the time ran out without one. */
  confirmedSelection: number | null;
  active: PublicPlayer;
}): ReactNode =>
  confirmedSelection === null ? (
    <InfoScreen role="status" data-testid="steal-timeout" title={t.stealTimeoutTitle} sub={t.stealTimeout} />
  ) : (
    <InfoScreen
      data-testid="steal-done"
      art={
        <span className={styles.check}>
          <Icon name="check" size={44} strokeWidth={3} />
        </span>
      }
      title={t.stealSaved}
      sub={t.stealSavedLead(t.positionShort(positionBounds(active.timeline, confirmedSelection)))}
    >
      <Chip tone="steal">{t.oneTokenLost}</Chip>
    </InfoScreen>
  );
