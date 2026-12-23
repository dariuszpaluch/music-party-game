import type { CSSProperties, ReactNode } from 'react';

import { medalOf } from '../../../shared/medal';
import type { Row } from '../../../shared/standingRows';
import { Avatar } from '../../../ui/Avatar';
import { NeonSign } from '../../../ui/NeonSign';
import { YearFill } from '../../../ui/SongCard';
import { useTvText } from '../../tvLang';
import styles from './EndChart.module.css';
import { barHeightOf } from './endScreen';

const ROW_START_S = 0.6;
const ROW_STEP_S = 0.12;
const BAR_STEP_S = 0.17;

const ChartRow = ({ player, place, index, turnSkip }: Row & { index: number; turnSkip: boolean }): ReactNode => {
  const t = useTvText();
  const medal = medalOf(place);

  return (
    <li
      className={`${styles.row} ${medal ? styles[medal] : ''}`}
      style={{ '--d': `${(ROW_START_S + index * ROW_STEP_S).toFixed(2)}s` } as CSSProperties}
      data-testid="end-row"
      data-place={place}
    >
      <span className={styles.place}>{place}</span>
      <span className={styles.who}>
        <Avatar avatar={player.avatar} name={player.name} color={player.color} size={38} />
        <span className={styles.name}>
          <span className={styles.nameText}>{player.name}</span>
          {turnSkip && <span className={styles.turnSkip}>{t.endWaiting}</span>}
        </span>
      </span>
      <span className={styles.bars} data-testid="end-bars" aria-hidden="true">
        {player.timeline.map((card, i) => (
          <span
            key={i}
            className={styles.bar}
            style={
              { height: `${barHeightOf(card.year)}%`, '--e': `${((i * BAR_STEP_S) % 1).toFixed(2)}s` } as CSSProperties
            }
          >
            <YearFill year={card.year} />
          </span>
        ))}
      </span>
      <span className={styles.cards} data-testid="end-cards">
        {player.timeline.length}
      </span>
      <span className={styles.stat} data-testid="end-right">
        {player.stats.right}
      </span>
      <span className={styles.stat} data-testid="end-steals">
        {player.stats.steals}
      </span>
      <span className={`${styles.stat} ${styles.tokens}`} data-testid="end-tokens">
        {player.tokens}
      </span>
    </li>
  );
};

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
