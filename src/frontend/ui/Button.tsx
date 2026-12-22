import type { ComponentProps, ReactNode } from 'react';

import styles from './Button.module.css';
import { Icon, type IconName } from './Icon';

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

const SIZES = {
  sm: { icon: 16, stroke: 2 },
  md: { icon: 18, stroke: 2 },
  lg: { icon: 20, stroke: 2.5 },
  xl: { icon: 22, stroke: 2.5 },
} as const;

export type ButtonSize = keyof typeof SIZES;

export type BadgeTone = 'neutral' | 'teal' | 'blue' | 'orange' | 'yellow';

export type ButtonProps = ComponentProps<'button'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  shape?: 'rounded' | 'pill';
  outline?: boolean;
  full?: boolean;
  icon?: IconName;
  iconRight?: IconName;
  sub?: ReactNode;
  badge?: ReactNode;
  badgeTone?: BadgeTone;
  meta?: ReactNode;
  /** A toggle: sets `aria-pressed`. */
  pressed?: boolean;
  /** Busy: sets `aria-busy`, and clicks do nothing and submit no form. */
  loading?: boolean;
};

const Loader = ({ size }: { size: number }): ReactNode => (
  <svg className={styles.loader} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <circle className={styles.disc} cx="12" cy="12" r="10.5" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeOpacity=".35" strokeWidth="1" />
    <path d="M12 3.5a8.5 8.5 0 0 1 6.5 3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <circle cx="12" cy="12" r="3" fill="currentColor" />
  </svg>
);

/** Without children it is an icon button: give it `aria-label`. */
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
      aria-disabled={loading || rest['aria-disabled']}
      onClick={(event) => {
        if (loading) {
          return event.preventDefault();
        }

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
