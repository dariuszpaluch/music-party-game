import type { CSSProperties, ReactNode } from 'react';

import type { PublicPlayer } from '../../../../shared/game';
import { Chip } from '../../../ui/Chip';
import { useTvText } from '../../tvLang';
import styles from './TimelineMarks.module.css';
import type { MarkSize } from './turnLayout';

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
}): ReactNode => {
  const t = useTvText();

  return (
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
};
