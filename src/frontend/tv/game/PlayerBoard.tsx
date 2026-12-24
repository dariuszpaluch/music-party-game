import type { ReactNode } from 'react';

import styles from './PlayerBoard.module.css';

/**
 * The TV layout of a Turn and its Reveal: the player `tab` joins the Timeline (`children`) in one L shape, and the
 * `song` sits in the corner of the L. The parts keep their place and size in every step.
 */
export const PlayerBoard = ({
  tab,
  song,
  timelineClassName,
  children,
}: {
  tab: ReactNode;
  song: ReactNode;
  timelineClassName?: string;
  children: ReactNode;
}): ReactNode => (
  <div className={styles.board}>
    <div className={styles.tab} data-testid="player-tab">
      {tab}
    </div>
    <div className={styles.song} data-testid="turn-song">
      {song}
    </div>
    <div className={`${styles.timelineBox} ${timelineClassName ?? ''}`} data-testid="timeline-box">
      {children}
    </div>
  </div>
);
