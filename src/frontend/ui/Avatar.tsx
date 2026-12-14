import type { CSSProperties, ReactNode } from 'react';

import type { AvatarId } from '../../shared/avatars';
import styles from './Avatar.module.css';

/** The ring colours of the canvas; `player` takes the player's own colour. */
const RINGS = {
  yellow: 'var(--yellow)',
  steal: 'var(--steal)',
  red: 'var(--red)',
  white: 'var(--text)',
  teal: 'var(--teal)',
} as const;

/** Ring around the picture: `player` = plays now, `steal` = steals (the canvas `green`). */
export type AvatarRing = keyof typeof RINGS | 'player';

/** From this size on the ring and its gap are 3 px wide, below 2 px (canvas `UI-Avatar`). */
const WIDE_FROM = 48;
/** The initial takes this share of the size. */
const INITIAL_SHARE = 0.43;

export type AvatarProps = {
  /** The picked picture; without one the initial shows on the player's colour. */
  avatar?: AvatarId | null;
  /** The player's name, for the initial. */
  name: string;
  /** The player's colour: the background of the initial and the `player` ring. */
  color: string;
  /** Width and height in px (default 56). */
  size?: number;
  ring?: AvatarRing;
  /** The colour between the picture and the ring: the background behind the avatar (default `var(--bg)`). */
  ringGap?: string;
  ringWidth?: number;
  /** A soft glow in the ring colour; needs `ring`. */
  glow?: boolean;
  gapWidth?: number;
  /** `round` sits on the label of a record. */
  shape?: 'squircle' | 'round';
  /** Greyed out: a player who is out of this step. */
  dim?: boolean;
  className?: string;
};

/**
 * A player's picture (canvas `UI-Avatar`, `DS-Avatars`), always with the same rounding; the initial on the player's
 * colour when there is no picture. Decorative: the name always stands next to it.
 * @param props - Picture, name, colour, size, ring, shape and dim state.
 * @returns the `<img>` or the initial.
 */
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
  const thin = size >= WIDE_FROM ? 3 : 2;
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
