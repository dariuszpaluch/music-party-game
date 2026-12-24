import type { CSSProperties, ReactNode } from 'react';

import { medalOf, type Medal } from '../../../shared/medal';
import type { Row } from '../../../shared/standingRows';
import { Icon } from '../../../ui/Icon';
import { Record as LedRecord } from '../../../ui/Record';
import { useTvText } from '../../tvLang';
import styles from './EndWinner.module.css';

const MEDAL_CLASS: Record<Medal, string> = { gold: styles.gold!, silver: styles.silver!, bronze: styles.bronze! };

export const RunnerCard = ({ player, place, delay }: Row & { delay: number }): ReactNode => {
  const t = useTvText();
  const medal = medalOf(place) ?? 'bronze';

  return (
    <div
      className={`${styles.runner} ${MEDAL_CLASS[medal]}`}
      style={{ '--d': `${delay}s` } as CSSProperties}
      data-testid="end-runner"
      data-place={place}
      data-medal={medal}
    >
      <LedRecord size={76} tone={medal} player={player} />
      <div className={styles.runnerText}>
        <span className={styles.award}>{t.endAwards[medal]}</span>
        <span className={styles.runnerName}>{player.name}</span>
        <span className={styles.runnerCards}>
          <Icon name="card" size={16} />
          {t.endCards(player.timeline.length)}
        </span>
      </div>
    </div>
  );
};
