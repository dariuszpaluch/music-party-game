import type { ReactNode } from 'react';

import { useTvText } from '../tvLang';
import styles from './PauseCover.module.css';

/** Covers its positioned parent, except the bottom bar. */
export const PauseCover = (): ReactNode => {
  const t = useTvText();

  return (
    <div className={styles.cover} role="status" data-testid="paused-cover">
      <span className={styles.bars} aria-hidden="true">
        <i className={styles.bar} />
        <i className={styles.bar} />
      </span>
      <span className={styles.title}>{t.pausedTitle}</span>
      <span className={styles.lead}>{t.pausedTv}</span>
    </div>
  );
};
