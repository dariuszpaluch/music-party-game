import type { ReactNode } from 'react';

import { useTvText } from './tvLang';
import styles from './YearsBar.module.css';

export const YearsBar = ({ done, total }: { done: number; total: number }): ReactNode => {
  const t = useTvText();

  return (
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
};
