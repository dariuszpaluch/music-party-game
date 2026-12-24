import type { CSSProperties, ReactNode } from 'react';

import { medalOf } from '../../../shared/medal';
import type { Row } from '../../../shared/standingRows';
import { Avatar } from '../../../ui/Avatar';
import { YearFill } from '../../../ui/SongCard';
import { useTvText } from '../../tvLang';
import styles from './EndChart.module.css';
import { barHeightOf } from './endScreen';

const ROW_START_S = 0.6;
const ROW_STEP_S = 0.12;
const BAR_STEP_S = 0.17;

export const ChartRow = ({ player, place, index, turnSkip }: Row & { index: number; turnSkip: boolean }): ReactNode => {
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
