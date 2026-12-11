import type { ComponentProps, ReactNode } from 'react';

import styles from './Chip.module.css';
import { Icon, type IconName } from './Icon';

/** Colour of a chip: an accent of the palette (`steal` is the lime the canvas calls `green`). */
export type ChipTone = 'neutral' | 'yellow' | 'steal' | 'red' | 'teal' | 'blue' | 'orange' | 'purple';

type ChipOwnProps = {
  children: ReactNode;
  tone?: ChipTone;
  /** Full colour with dark text, for important captions; otherwise the dark label colour with a thin outline. */
  solid?: boolean;
  /** sm 13 px (over a card), md 15 px (a header). */
  size?: 'sm' | 'md';
  icon?: IconName;
  iconRight?: IconName;
};

/** Without `onClick` the chip is a `<span>` and takes span props; with `onClick` it is a `<button>` and takes button props. */
export type ChipProps = ChipOwnProps &
  (
    | ({ onClick?: undefined } & Omit<ComponentProps<'span'>, 'children' | 'onClick'>)
    | Omit<ComponentProps<'button'>, 'children' | 'type'>
  );

/**
 * Small label for rounds, statuses and captions over cards (canvas `UI-Chip`, `DS-Chips`). With `onClick` it is a
 * button. Native span (or button) props pass through.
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
  ...native
}: ChipProps): ReactNode => {
  const iconSize = size === 'sm' ? 14 : 16;
  const content = (
    <>
      {icon && <Icon name={icon} size={iconSize} strokeWidth={2.4} />}
      {children}
      {iconRight && <Icon name={iconRight} size={iconSize} strokeWidth={2.4} />}
    </>
  );
  const classes = (extra?: string): string =>
    [styles.chip, styles[tone], styles[size], solid && styles.solid, extra, native.className].filter(Boolean).join(' ');
  return native.onClick ? (
    <button {...native} type="button" className={classes(styles.button)}>
      {content}
    </button>
  ) : (
    <span {...native} className={classes()}>
      {content}
    </span>
  );
};
