import type { CSSProperties, ReactNode } from 'react';

import { DICTIONARY } from '../../shared/i18n';
import { medalOf } from '../../shared/medal';
import { Avatar } from '../../ui/Avatar';
import { NeonSign } from '../../ui/NeonSign';
import { YearFill } from '../../ui/SongCard';
import styles from './EndChart.module.css';
import { barHeightOf, type Row } from './endScreen';

const t = DICTIONARY.pl;

/** Seconds before the first row slides in (after the sign has started), and the step between rows. */
const ROW_START_S = 0.6;
const ROW_STEP_S = 0.12;
/** Each bar of the equalizer starts a little later than the one before. */
const BAR_STEP_S = 0.17;

/**
 * One row of the chart: place chip (in the medal colour for the first three real places), avatar, name, an equalizer
 * bar per card coloured by its year, the card count, the right guesses, the steals and the tokens.
 * @param props - The row, its index (for the entry delay) and whether the player joined after the start.
 * @returns the list item.
 */
const ChartRow = ({ player, place, index, late }: Row & { index: number; late: boolean }): ReactNode => {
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
          {late && <span className={styles.late}>{t.endWaiting}</span>}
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

/**
 * "LISTA PRZEBOJÓW" (canvas `Host-End`): every player as a row of a hit list, best first. It scrolls when there are
 * many players.
 * @param props - All rows of the ranking and the ids of the players who joined after the start.
 * @returns the section.
 */
export const EndChart = ({ rows, pending }: { rows: Row[]; pending: string[] }): ReactNode => (
  <section className={styles.chart} aria-label={t.endChart} data-testid="end-chart">
    <div className={`${styles.grid} ${styles.head}`}>
      <h2 className={styles.title}>
        <NeonSign tone="pink" text={t.endChart.toLocaleUpperCase('pl')} mode="faulty" size={24} delay={0.4} />
      </h2>
      <span>{t.endColumns.timeline}</span>
      <span className={styles.right}>{t.endColumns.cards}</span>
      <span className={styles.right}>{t.endColumns.right}</span>
      <span className={styles.right}>{t.endColumns.steals}</span>
      <span className={styles.right}>{t.endColumns.tokens}</span>
    </div>
    <ol className={styles.list} data-testid="end-list">
      {rows.map((row, index) => (
        <ChartRow key={row.player.id} {...row} index={index} late={pending.includes(row.player.id)} />
      ))}
    </ol>
  </section>
);
