import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';

import { useTvText } from '../tvLang';
import { timelineRowsOf, VISIBLE_ROWS, type ScreenSize } from './timelineRows';
import styles from './TvTimeline.module.css';

/** One place of the Timeline: it gets the class that gives its card the size of the Timeline. */
export type TimelinePlace = (cardClassName: string) => ReactNode;

const subscribeToResize = (onChange: () => void): (() => void) => {
  window.addEventListener('resize', onChange);

  return () => window.removeEventListener('resize', onChange);
};

const useScreenSize = (): ScreenSize => ({
  width: useSyncExternalStore(
    subscribeToResize,
    () => innerWidth,
    () => 0,
  ),
  height: useSyncExternalStore(
    subscribeToResize,
    () => innerHeight,
    () => 0,
  ),
});

/**
 * The TV Timeline of the Active player: up to 4 big cards in one row, more in rows of one card size, of which two show.
 * When the rows do not fit, it scrolls by whole rows to the row of `focusPlace` (with reduced motion it jumps), and a bar
 * on the right shows which rows are on screen.
 */
export const TvTimeline = ({
  places,
  focusPlace,
  'data-testid': testId,
}: {
  places: readonly TimelinePlace[];
  focusPlace: number | null;
  'data-testid'?: string;
}): ReactNode => {
  const t = useTvText();
  const rows = timelineRowsOf({ places: places.length, screen: useScreenSize(), focusPlace });
  const cards = places.map((place, i) => (
    <div key={i} className={styles.place}>
      {place(styles.card)}
    </div>
  ));

  if (rows.cardSize === 'big') {
    return (
      <div className={`${styles.timeline} ${styles.big}`} data-testid={testId} data-size="big">
        {cards}
      </div>
    );
  }

  const { perRow, rowCount, topRow } = rows;
  const scrolls = rowCount > VISIBLE_ROWS;
  const style = { '--per-row': perRow, '--top-row': topRow, '--row-count': rowCount } as CSSProperties;

  return (
    <div
      className={`${styles.timeline} ${styles.rows}`}
      style={style}
      data-testid={testId}
      data-size="row"
      data-top-row={topRow}
    >
      <div className={styles.window} data-testid="timeline-window">
        <div className={styles.grid}>{cards}</div>
      </div>
      {scrolls && (
        <div
          className={styles.bar}
          role="img"
          aria-label={t.timelineRowsShown(topRow + 1, topRow + VISIBLE_ROWS, rowCount)}
          data-testid="timeline-rows-bar"
        >
          <div className={styles.thumb} />
        </div>
      )}
    </div>
  );
};
