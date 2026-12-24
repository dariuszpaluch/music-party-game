import type { CSSProperties, ReactNode } from 'react';

import type { PublicPlayer } from '../../../../shared/game';
import { PlayerAvatar } from '../../../shared/PlayerAvatar';
import { useTvText } from '../../tvLang';
import styles from './TimelineMarks.module.css';

/** The content of the Thief's place, in the thief's colour: a Selection (dashed) or the Confirmed selection. */
export const ThiefPlaceContent = ({
  thief,
  state,
}: {
  thief: PublicPlayer;
  state: 'selection' | 'confirmed';
}): ReactNode => {
  const t = useTvText();

  return (
    <div
      style={{ '--player': thief.color } as CSSProperties}
      data-testid="steal-position"
      data-flip="thief"
      data-state={state}
    >
      <div className={styles.steal} data-state={state}>
        <PlayerAvatar avatar={thief.avatar} className={styles.stealAvatar} />
        <span className={styles.stealName}>{thief.name}</span>
        <span className={styles.stealVerb}>{t.stealsTv}</span>
      </div>
    </div>
  );
};
