import type { CSSProperties, ReactNode } from 'react';

import type { PublicPlayer } from '../../../../shared/game';
import { PlayerAvatar } from '../../../shared/PlayerAvatar';
import { Icon } from '../../../ui/Icon';
import { useTvText } from '../../tvLang';
import styles from './TimelineMarks.module.css';

const NOTE_CORNERS = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'] as const;

/**
 * The choice of the Active player, in the player's colour: a Selection or the Confirmed selection. `missed`: the wrong
 * Position at the Reveal, in grey.
 */
export const MysteryCard = ({
  player,
  state = 'confirmed',
  className,
}: {
  player: PublicPlayer;
  state?: 'selection' | 'confirmed' | 'missed';
  className?: string;
}): ReactNode => {
  const t = useTvText();
  const missed = state === 'missed';

  return (
    <div
      className={[styles.choice, className].filter(Boolean).join(' ')}
      style={{ '--player': missed ? 'var(--text-3)' : player.color, '--lit': player.color } as CSSProperties}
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
        <span className={styles.sub}>{missed ? t.missedMark : t.playingNowCard}</span>
        {missed && (
          <span className={styles.badge} data-state="missed">
            <Icon name="x" />
          </span>
        )}
      </div>
    </div>
  );
};
