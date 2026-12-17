import type { CSSProperties, ReactNode } from 'react';

import type { PublicPlayer } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { Avatar } from '../../ui/Avatar';
import { Chip } from '../../ui/Chip';
import { Tokens } from '../../ui/Tokens';
import styles from './TimelineMarks.module.css';

const t = DICTIONARY.pl;

/** Same sizes as `SongCard`: md 132x150, sm 92x118, xs 80x96, xxs 60x64. */
export type MarkSize = 'md' | 'sm' | 'xs' | 'xxs';

const STEAL_AVATAR_SIZE: { [S in MarkSize]: number } = { md: 48, sm: 36, xs: 36, xxs: 24 };

const BAR_COLORS = ['purple', 'orange', 'pink', 'teal', 'yellow', 'blue', 'green'] as const;

export const MysteryCard = ({
  player,
  size = 'md',
  pointed = false,
  className,
}: {
  player?: PublicPlayer;
  size?: MarkSize;
  pointed?: boolean;
  className?: string;
}): ReactNode => (
  <div
    className={[styles.mark, styles[size], styles.mystery, pointed && styles.pointed, className]
      .filter(Boolean)
      .join(' ')}
    data-testid="mystery-card"
    data-pointed={pointed}
    data-flip="mystery"
  >
    {player && (
      <span className={styles.chip}>
        <Chip tone="blue" solid size="sm">
          {player.name}
        </Chip>
      </span>
    )}
    <span className={styles.bars} aria-hidden="true">
      {BAR_COLORS.map((color, k) => (
        <i key={color} style={{ '--c': `var(--${color})`, '--k': k } as CSSProperties} />
      ))}
    </span>
    <span className={styles.q}>?</span>
    <span className={styles.sub}>{t.playingNowCard}</span>
  </div>
);

export const StealCard = ({
  thief,
  size = 'md',
  className,
}: {
  thief: PublicPlayer;
  size?: MarkSize;
  className?: string;
}): ReactNode => (
  <div
    className={[styles.mark, styles[size], styles.steal, className].filter(Boolean).join(' ')}
    data-testid="steal-gap"
  >
    <span className={styles.chip}>
      <Chip tone="steal" solid size="sm" icon="arrow-down">
        {t.stealCardLabel}
      </Chip>
    </span>
    <Avatar
      avatar={thief.avatar}
      name={thief.name}
      color={thief.color}
      size={STEAL_AVATAR_SIZE[size]}
      ring="steal"
      ringGap="var(--steal-label)"
      ringWidth={2}
      gapWidth={3}
    />
    <span className={styles.stealName}>{thief.name}</span>
    <span className={styles.cost}>
      <Tokens count={1} max={1} size="sm" lang="pl" />
      {t.oneTokenLost}
    </span>
  </div>
);
