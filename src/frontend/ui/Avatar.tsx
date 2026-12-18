import type { CSSProperties, ReactNode } from 'react';

import type { AvatarId } from '../../shared/avatars';
import styles from './Avatar.module.css';

const RINGS = {
  yellow: 'var(--yellow)',
  steal: 'var(--steal)',
  red: 'var(--red)',
  white: 'var(--text)',
  teal: 'var(--teal)',
} as const;

/** `player` takes the player's own colour. */
export type AvatarRing = keyof typeof RINGS | 'player';

const WIDE_RING_FROM_PX = 48;
const INITIAL_SHARE = 0.43;

export type AvatarProps = {
  avatar?: AvatarId | null;
  name: string;
  color: string;
  /** Width and height in px. */
  size?: number;
  ring?: AvatarRing;
  /** The colour between the picture and the ring: the background behind the avatar. */
  ringGap?: string;
  ringWidth?: number;
  /** Needs `ring`. */
  glow?: boolean;
  gapWidth?: number;
  shape?: 'squircle' | 'round';
  dim?: boolean;
  className?: string;
};

/** Decorative: the name always stands next to it. */
export const Avatar = ({
  avatar,
  name,
  color,
  size = 56,
  ring,
  ringGap = 'var(--bg)',
  ringWidth,
  glow = false,
  gapWidth,
  shape = 'squircle',
  dim = false,
  className,
}: AvatarProps): ReactNode => {
  const thin = size >= WIDE_RING_FROM_PX ? 3 : 2;
  const style = {
    width: size,
    height: size,
    fontSize: Math.round(size * INITIAL_SHARE),
    '--avatar-color': color,
    ...(ring && {
      '--ring': ring === 'player' ? color : RINGS[ring],
      '--ring-gap': ringGap,
      '--ring-w': `${ringWidth ?? thin}px`,
      '--gap-w': `${gapWidth ?? thin}px`,
    }),
  } as CSSProperties;
  const classes = [
    styles.avatar,
    styles[shape],
    ring && styles.ringed,
    ring && glow && styles.glow,
    dim && styles.dim,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return avatar ? (
    <img className={classes} style={style} src={`/public/avatars/${avatar}.svg`} alt="" draggable={false} />
  ) : (
    <span className={`${classes} ${styles.initial}`} style={style} aria-hidden="true">
      {name.charAt(0).toUpperCase()}
    </span>
  );
};
