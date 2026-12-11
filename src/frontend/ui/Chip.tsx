import type { ReactNode } from 'react';

import styles from './Chip.module.css';
import { Icon, type IconName } from './Icon';

/** Colour of a chip: an accent of the palette (`steal` is the lime the canvas calls `green`). */
export type ChipTone = 'neutral' | 'yellow' | 'steal' | 'red' | 'teal' | 'blue' | 'orange' | 'purple';

export type ChipProps = {
  children: ReactNode;
  tone?: ChipTone;
  /** Full colour with dark text, for important captions; otherwise the dark label colour with a thin outline. */
  solid?: boolean;
  /** sm 13 px (over a card), md 15 px (a header). */
  size?: 'sm' | 'md';
  icon?: IconName;
  iconRight?: IconName;
  /** Makes the chip a button, e.g. "niepewny" opens the song editor. */
  onClick?: () => void;
  'aria-label'?: string;
  className?: string;
};

/**
 * Small label for rounds, statuses and captions over cards (canvas `UI-Chip`, `DS-Chips`). With `onClick` it is a
 * button.
 * @param props - Text, tone, size, icons and an optional click handler.
 * @returns a `<span>` or a `<button>`.
 */
export const Chip = ({
  children,
  tone = 'neutral',
  solid = false,
  size = 'md',
  icon,
  iconRight,
  onClick,
  'aria-label': ariaLabel,
  className,
}: ChipProps): ReactNode => {
  const iconSize = size === 'sm' ? 14 : 16;
  const classes = [styles.chip, styles[tone], styles[size], solid && styles.solid, onClick && styles.button, className]
    .filter(Boolean)
    .join(' ');
  const content = (
    <>
      {icon && <Icon name={icon} size={iconSize} strokeWidth={2.4} />}
      {children}
      {iconRight && <Icon name={iconRight} size={iconSize} strokeWidth={2.4} />}
    </>
  );
  return onClick ? (
    <button type="button" className={classes} aria-label={ariaLabel} onClick={onClick}>
      {content}
    </button>
  ) : (
    <span className={classes} aria-label={ariaLabel}>
      {content}
    </span>
  );
};
