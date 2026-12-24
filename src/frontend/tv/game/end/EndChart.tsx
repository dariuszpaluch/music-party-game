import type { ReactNode } from 'react';

import type { Row } from '../../../shared/standingRows';
import { NeonSign } from '../../../ui/NeonSign';
import { useTvText } from '../../tvLang';
import { ChartRow } from './ChartRow';
import styles from './EndChart.module.css';

export const EndChart = ({ rows, turnSkip }: { rows: Row[]; turnSkip: string[] }): ReactNode => {
  const t = useTvText();

  return (
    <section className={styles.chart} aria-label={t.endChart} data-testid="end-chart">
      <div className={`${styles.grid} ${styles.head}`}>
        <h2 className={styles.title}>
          <NeonSign
            lang={t.lang}
            tone="pink"
            text={t.endChart.toLocaleUpperCase(t.lang)}
            mode="faulty"
            size={24}
            delay={0.4}
          />
        </h2>
        <span>{t.endColumns.timeline}</span>
        <span className={styles.right}>{t.endColumns.cards}</span>
        <span className={styles.right}>{t.endColumns.right}</span>
        <span className={styles.right}>{t.endColumns.steals}</span>
        <span className={styles.right}>{t.endColumns.tokens}</span>
      </div>
      <ol className={styles.list} data-testid="end-list">
        {rows.map((row, index) => (
          <ChartRow key={row.player.id} {...row} index={index} turnSkip={turnSkip.includes(row.player.id)} />
        ))}
      </ol>
    </section>
  );
};
