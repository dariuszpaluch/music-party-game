import type { ReactNode } from 'react';

import { DICTIONARY } from '../shared/i18n';
import styles from './YearsBar.module.css';

const t = DICTIONARY.pl;

/**
 * The progress bar of the year check (settings and song list).
 * @param props - Songs done and all songs to check.
 * @returns the bar.
 */
export const YearsBar = ({ done, total }: { done: number; total: number }): ReactNode => (
  <div
    className={styles.bar}
    role="progressbar"
    aria-label={t.yearsProgressLabel}
    aria-valuemin={0}
    aria-valuemax={total}
    aria-valuenow={done}
  >
    <span className={styles.fill} style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
  </div>
);
