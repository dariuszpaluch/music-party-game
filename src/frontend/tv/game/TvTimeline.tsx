import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';

import { useTvText } from '../tvLang';
import { timelineRowsOf, VISIBLE_ROWS, type RevealPlaces, type ScreenSize } from './timelineRows';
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
 * on the right shows which rows are on screen. The rows sit at the top of the box. With `cutsRow` they may get less room
 * than two rows: then the window cuts the row without `focusPlace`. `reveal`: see `timelineRowsOf`.
 */
export const TvTimeline = ({
  places,
  focusPlace,
  cutsRow = false,
  reveal,
  'data-testid': testId,
}: {
  places: readonly TimelinePlace[];
  focusPlace: number | null;
  cutsRow?: boolean;
  reveal?: RevealPlaces;
  'data-testid'?: string;
}): ReactNode => {
  const t = useTvText();
  const rows = timelineRowsOf({ places: places.length, screen: useScreenSize(), focusPlace, reveal });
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
  const focusBelow = focusPlace !== null && Math.floor(focusPlace / perRow) > topRow;
  const style = { '--per-row': perRow, '--top-row': topRow, '--row-count': rowCount } as CSSProperties;

  return (
    <div
      className={[styles.timeline, styles.rows, cutsRow && styles.cutsRow].filter(Boolean).join(' ')}
      style={style}
      data-testid={testId}
      data-size="row"
      data-top-row={topRow}
    >
      <div
        className={focusBelow ? `${styles.window} ${styles.focusBelow}` : styles.window}
        data-testid="timeline-window"
      >
        <div className={styles.frame}>
          <div className={styles.grid}>{cards}</div>
        </div>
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
