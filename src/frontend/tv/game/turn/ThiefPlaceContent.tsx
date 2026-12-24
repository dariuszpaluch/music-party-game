import type { CSSProperties, ReactNode } from 'react';

import type { PublicPlayer } from '../../../../shared/game';
import { PlayerAvatar } from '../../../shared/PlayerAvatar';
import { Icon } from '../../../ui/Icon';
import { useTvText } from '../../tvLang';
import styles from './TimelineMarks.module.css';

type ThiefPlaceState = 'selection' | 'confirmed' | 'won' | 'missed';

/**
 * The content of the Thief's place. In the Turn it has the thief's colour: a Selection (dashed) or the Confirmed
 * selection. In the Reveal it says how the Steal ended.
 */
export const ThiefPlaceContent = ({ thief, state }: { thief: PublicPlayer; state: ThiefPlaceState }): ReactNode => {
  const t = useTvText();
  const result = {
    selection: undefined,
    confirmed: undefined,
    won: { icon: 'check', verb: t.stealWonMark, effect: t.revealPlusCard },
    missed: { icon: 'x', verb: t.missedMark, effect: t.oneTokenLost },
  } as const satisfies Record<ThiefPlaceState, unknown>;
  const ended = result[state];

  return (
    <div
      style={{ '--player': thief.color } as CSSProperties}
      data-testid="steal-position"
      data-flip="thief"
      data-state={state}
    >
      <div className={styles.steal} data-state={state}>
        <span className={styles.stealPicture}>
          <PlayerAvatar avatar={thief.avatar} className={styles.stealAvatar} />
          {ended && (
            <span className={styles.badge} data-state={state}>
              <Icon name={ended.icon} />
            </span>
          )}
        </span>
        <span className={styles.stealName}>{thief.name}</span>
        <span className={styles.stealVerb}>{ended?.verb ?? t.stealsTv}</span>
        {ended && <span className={styles.stealEffect}>{ended.effect}</span>}
      </div>
    </div>
  );
};
