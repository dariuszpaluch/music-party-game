import type { CSSProperties, ReactNode } from 'react';

import type { PublicPlayer } from '../../../shared/game';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import { Icon } from '../../ui/Icon';
import { useTvText } from '../tvLang';
import styles from './TimelineMarks.module.css';

const NOTE_CORNERS = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'] as const;

/** The choice of the Active player, in the player's colour: a Selection or the Confirmed selection. */
export const MysteryCard = ({
  player,
  state = 'confirmed',
  className,
}: {
  player: PublicPlayer;
  state?: 'selection' | 'confirmed';
  className?: string;
}): ReactNode => {
  const t = useTvText();

  return (
    <div
      className={[styles.choice, className].filter(Boolean).join(' ')}
      style={{ '--player': player.color } as CSSProperties}
      data-testid="mystery-card"
      data-flip="mystery"
      data-state={state}
    >
      <span className={styles.player} data-testid="mystery-player">
        <PlayerAvatar avatar={player.avatar} className={styles.playerAvatar} />
        <span className={styles.playerName}>{player.name}</span>
        {state === 'selection' && <span> {t.selectsTv}</span>}
      </span>
      <div className={`${styles.mark} ${styles.mystery}`} data-testid="mystery-face">
        {NOTE_CORNERS.map((corner) => (
          <span key={corner} className={`${styles.note} ${styles[corner]}`}>
            <Icon name="music" />
          </span>
        ))}
        <span className={styles.q}>?</span>
        <span className={styles.sub}>{t.playingNowCard}</span>
      </div>
    </div>
  );
};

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
