import type { CSSProperties, ReactNode } from 'react';

import type { PublicPlayer } from '../../shared/game';
import { Avatar } from './Avatar';
import styles from './Record.module.css';
import { useReducedMotion } from './useReducedMotion';

/** `gold`, `silver` and `bronze` are the places 1 to 3. `black` is below 3rd. */
export type RecordTone = 'gold' | 'silver' | 'bronze' | 'green' | 'teal' | 'blue' | 'pink' | 'purple' | 'black';

const SMALL_RECORD_BELOW_PX = 48;
const AVATAR_SHARE = 0.46;

export type RecordProps = {
  /** Width and height in px. */
  size?: number;
  tone?: RecordTone;
  color?: string;
  player?: Pick<PublicPlayer, 'avatar' | 'name' | 'color'>;
  note?: boolean;
  spin?: boolean;
  avatarClassName?: string;
  className?: string;
};

/** Decorative: it is `aria-hidden`. With reduced motion it stands still. */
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
  const small = size < SMALL_RECORD_BELOW_PX;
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
