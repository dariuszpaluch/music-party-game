import type { CSSProperties, ReactNode } from 'react';

import type { PublicPlayer } from '../../shared/game';
import { Avatar } from './Avatar';
import styles from './Record.module.css';
import { useReducedMotion } from './useReducedMotion';

/** `gold` (1st place, the brand yellow), `silver` (2nd), `bronze` (3rd), `black` (below 3rd: a dim, unlit record), or a year and player colour. */
export type RecordTone = 'gold' | 'silver' | 'bronze' | 'green' | 'teal' | 'blue' | 'pink' | 'purple' | 'black';

/** Below this size the record drops its grooves and draws thicker tubes, so it still reads. */
const SMALL_BELOW = 48;
const AVATAR_SHARE = 0.46;

export type RecordProps = {
  /** Width and height in px (default 104). */
  size?: number;
  tone?: RecordTone;
  /** Any CSS colour instead of the tone, e.g. the player's colour. */
  color?: string;
  player?: Pick<PublicPlayer, 'avatar' | 'name' | 'color'>;
  note?: boolean;
  /** false: the record stands still (pause). */
  spin?: boolean;
  avatarClassName?: string;
  className?: string;
};

/** One record for the whole app. Decorative (`aria-hidden`). With reduced motion it stands still. */
export const Record = ({
  size = 104,
  tone = 'gold',
  color,
  player,
  note = false,
  spin = true,
  avatarClassName,
  className,
}: RecordProps): ReactNode => {
  const reduced = useReducedMotion();
  const small = size < SMALL_BELOW;
  const avatarSize = Math.round(size * AVATAR_SHARE);
  const style = { width: size, height: size, ...(color && { '--tone': color }) } as CSSProperties;

  return (
    <div
      className={[styles.record, styles[tone], small && styles.small, className].filter(Boolean).join(' ')}
      style={style}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="48" className={styles.disc} />
        <circle cx="50" cy="50" r="46" className={styles.tube} strokeWidth={small ? 5 : 3.2} />
        {!small && (
          <g className={styles.grooves}>
            <circle cx="50" cy="50" r="40" />
            <circle cx="50" cy="50" r="35" />
            <circle cx="50" cy="50" r="30" />
          </g>
        )}
        <path
          d="M50 12a38 38 0 0 1 30 15"
          className={spin && !reduced ? `${styles.shine} ${styles.spin}` : styles.shine}
          strokeWidth={small ? 3.5 : 2}
        />
        <circle cx="50" cy="50" r="24" className={`${styles.tube} ${styles.label}`} strokeWidth={small ? 3 : 2} />
      </svg>
      {note && !player && (
        <svg className={styles.note} viewBox="0 0 24 24">
          <path d="M10 3v11.3A3.6 3.6 0 1 0 12.2 17.6V8h5.3V3z" />
        </svg>
      )}
      {player && (
        <span className={styles.onLabel}>
          <Avatar
            avatar={player.avatar}
            name={player.name}
            color={player.color}
            size={avatarSize}
            shape="round"
            className={avatarClassName}
          />
        </span>
      )}
    </div>
  );
};
