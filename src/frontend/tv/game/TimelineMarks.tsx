import type { CSSProperties, ReactNode } from 'react';

import type { PublicPlayer } from '../../../shared/game';
import { PlayerAvatar } from '../../shared/PlayerAvatar';
import { Avatar } from '../../ui/Avatar';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { Tokens } from '../../ui/Tokens';
import { useTvText } from '../tvLang';
import styles from './TimelineMarks.module.css';

const STEAL_AVATAR_SIZE = 48;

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

export const StealCard = ({ thief, className }: { thief: PublicPlayer; className?: string }): ReactNode => {
  const t = useTvText();

  return (
    <div className={[styles.mark, styles.steal, className].filter(Boolean).join(' ')} data-testid="steal-position">
      <span className={styles.chip}>
        <Chip tone="steal" solid size="sm" icon="arrow-down">
          {t.stealCardLabel}
        </Chip>
      </span>
      <Avatar
        avatar={thief.avatar}
        name={thief.name}
        color={thief.color}
        size={STEAL_AVATAR_SIZE}
        ring="steal"
        ringGap="var(--steal-label)"
        ringWidth={2}
        gapWidth={3}
      />
      <span className={styles.stealName}>{thief.name}</span>
      <span className={styles.cost}>
        <Tokens count={1} max={1} size="sm" lang={t.lang} />
        {t.oneTokenLost}
      </span>
    </div>
  );
};
