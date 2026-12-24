import { Fragment, type CSSProperties, type ReactNode } from 'react';

import { useTvText } from '../tvLang';
import { timelineRowsOf, VISIBLE_ROWS } from './timelineRows';
import styles from './TvTimeline.module.css';
import { useScreenSize } from './useScreenSize';

export type TimelinePlace = (cardClassName: string) => ReactNode;

/**
 * `before`: the index of the place after it, or the number of places after the last one. `joinsNext`: one lime frame holds
 * it and the place after it.
 */
export type ThiefPlace = { before: number; content: ReactNode; joinsNext?: boolean };

/**
 * The TV Timeline of the Active player: rows of cards of one size, of which two show.
 * When the rows do not fit, it scrolls by whole rows to the row of `focusPlace` (with reduced motion it jumps), and a bar
 * on the right shows which rows are on screen. The rows sit at the top of the box. With `canCutRow` they may get less room
 * than two rows: then the window cuts the row without `focusPlace`, and the rows do not scroll to the Thief's place. The Thief's place (`thief`) stands between two places and
 * moves no card to another row.
 */
export const TvTimeline = ({
  places,
  focusPlace,
  canCutRow = false,
  thief,
  'data-testid': testId,
}: {
  places: readonly TimelinePlace[];
  focusPlace: number | null;
  canCutRow?: boolean;
  thief?: ThiefPlace;
  'data-testid'?: string;
}): ReactNode => {
  const t = useTvText();
  const { perRow, rowCount, topRow, thiefRow } = timelineRowsOf({
    places: places.length,
    screen: useScreenSize(),
    focusPlace,
    thiefPlace: thief?.before,
    keepsFocusRow: canCutRow,
  });
  const hasHiddenRows = rowCount > VISIBLE_ROWS;
  const isFocusBelowTopRow = focusPlace !== null && Math.floor(focusPlace / perRow) > topRow;
  const style = { '--per-row': perRow, '--top-row': topRow, '--row-count': rowCount } as CSSProperties;

  const rowAt = (row: number): ReactNode => {
    const start = row * perRow;
    const rowPlaces = places.slice(start, start + perRow);
    const thiefHere = row === thiefRow ? thief : undefined;
    const thiefBox = thiefHere && <div className={styles.thief}>{thiefHere.content}</div>;
    const isFull = thiefHere && rowPlaces.length === perRow;

    return (
      <div key={row} className={isFull ? `${styles.row} ${styles.fullWithThief}` : styles.row}>
        {rowPlaces.map((place, i) => {
          const placeBox = <div className={styles.place}>{place(styles.card)}</div>;

          if (thiefHere?.before !== start + i) {
            return <Fragment key={i}>{placeBox}</Fragment>;
          }

          return (
            <div key={i} className={thiefHere.joinsNext ? styles.joined : styles.apart}>
              {thiefBox}
              {placeBox}
            </div>
          );
        })}
        {thiefHere?.before === start + rowPlaces.length && thiefBox}
      </div>
    );
  };

  return (
    <div
      className={[styles.sizes, styles.timeline, canCutRow && styles.cutsRow].filter(Boolean).join(' ')}
      style={style}
      data-testid={testId}
      data-top-row={topRow}
    >
      <div
        className={isFocusBelowTopRow ? `${styles.window} ${styles.focusBelow}` : styles.window}
        data-testid="timeline-window"
      >
        <div className={styles.frame}>
          <div className={styles.grid} data-flip-frame>
            {Array.from({ length: rowCount }, (_, row) => rowAt(row))}
          </div>
        </div>
      </div>
      {hasHiddenRows && (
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
