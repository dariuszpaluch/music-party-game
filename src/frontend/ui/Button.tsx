import type { ComponentProps, ReactNode } from 'react';

import styles from './Button.module.css';
import { Icon, type IconName } from './Icon';

/** Colour and meaning of a button (canvas `UI-Button`); `steal` is the lime steal button ("Kradnij…"). */
export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'tonal'
  | 'ghost'
  | 'gold'
  | 'success'
  | 'steal'
  | 'danger'
  | 'warning'
  | 'dashed'
  | 'inverse'
  | 'surface';

/** Icon size and stroke per button size; the heights live in the CSS module. */
const SIZES = {
  sm: { icon: 16, stroke: 2 },
  md: { icon: 18, stroke: 2 },
  lg: { icon: 20, stroke: 2.5 },
  xl: { icon: 22, stroke: 2.5 },
} as const;

/** Height of a button: sm 40, md 44, lg 48, xl 56 px. */
export type ButtonSize = keyof typeof SIZES;

/** Colours of the small tag after the label. */
export type BadgeTone = 'neutral' | 'teal' | 'blue' | 'orange' | 'yellow';

export type ButtonProps = ComponentProps<'button'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  shape?: 'rounded' | 'pill';
  /** A filled variant (or gold) as a coloured frame on a transparent background. */
  outline?: boolean;
  /** Fills the width it gets, with tighter padding; the label may wrap between words (narrow grid cells). */
  full?: boolean;
  icon?: IconName;
  iconRight?: IconName;
  /** A small second line under the label. */
  sub?: ReactNode;
  badge?: ReactNode;
  badgeTone?: BadgeTone;
  /** Grey text pushed to the right, for list links ("Gracze · 9 przy stole"). */
  meta?: ReactNode;
  /** A toggle: sets `aria-pressed` and fills the button with light. */
  pressed?: boolean;
  /** Busy: `aria-busy`, a spinning record instead of the icon, clicks do nothing. */
  loading?: boolean;
};

/**
 * The spinning record shown while a button is busy.
 * @param props - Size in px.
 * @returns the SVG.
 */
const Loader = ({ size }: { size: number }): ReactNode => (
  <svg className={styles.loader} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <circle className={styles.disc} cx="12" cy="12" r="10.5" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="1" />
    <path d="M12 3.5a8.5 8.5 0 0 1 6.5 3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <circle cx="12" cy="12" r="3" fill="currentColor" />
  </svg>
);

/**
 * The one button of the game (canvas `UI-Button`, `DS-Buttons`), neon "LED tube" look: primary always glows, the
 * others light up on hover and keyboard focus and fill with light when pressed. Without children it is a square
 * (or round, with `pill`) icon button: give it `aria-label`. Native button props pass through.
 * @param props - Look, icon, extras and the native button props.
 * @returns the `<button>`.
 */
export const Button = ({
  variant = 'secondary',
  size = 'md',
  shape = 'rounded',
  outline = false,
  full = false,
  icon,
  iconRight,
  sub,
  badge,
  badgeTone = 'neutral',
  meta,
  pressed,
  loading = false,
  type = 'button',
  className,
  children,
  onClick,
  ...rest
}: ButtonProps): ReactNode => {
  const { icon: iconSize, stroke } = SIZES[size];
  const iconOnly = children === undefined || children === null || children === false;
  const classes = [
    styles.button,
    styles[variant],
    styles[size],
    shape === 'pill' && styles.pill,
    outline && styles.outline,
    full && styles.full,
    iconOnly && styles.iconOnly,
    meta !== undefined && styles.withMeta,
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      {...rest}
      type={type}
      className={classes}
      aria-pressed={pressed}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={(event) => {
        // Busy: the click must not run the action again, nor submit the form
        if (loading) return event.preventDefault();
        onClick?.(event);
      }}
    >
      {loading ? <Loader size={iconSize} /> : icon && <Icon name={icon} size={iconSize} strokeWidth={stroke} />}
      {!iconOnly && (
        <span className={styles.text}>
          <span>{children}</span>
          {sub && <span className={styles.sub}>{sub}</span>}
        </span>
      )}
      {badge && <span className={`${styles.badge} ${styles[`badge-${badgeTone}`]}`}>{badge}</span>}
      {meta && <span className={styles.meta}>{meta}</span>}
      {iconRight && <Icon name={iconRight} size={iconSize} strokeWidth={2.5} />}
    </button>
  );
};
