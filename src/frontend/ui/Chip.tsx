import type { ComponentProps, ReactNode } from 'react';

import styles from './Chip.module.css';
import { Icon, type IconName } from './Icon';

export type ChipTone = 'neutral' | 'yellow' | 'steal' | 'red' | 'teal' | 'blue' | 'orange' | 'purple';

const ICON_LOOK = {
  sm: { size: 14, strokeWidth: 2.4 },
  md: { size: 16, strokeWidth: 2.4 },
  icon: { size: 18, strokeWidth: 2 },
} as const;

type ChipOwnProps = {
  children: ReactNode;
  tone?: ChipTone;
  solid?: boolean;
  /** `icon`: the bare icon in the colour of the tone, with no pill. */
  size?: keyof typeof ICON_LOOK;
  icon?: IconName;
  iconRight?: IconName;
};

/** With `onClick` the chip is a `<button>` and takes button props; without it, a `<span>`. */
export type ChipProps = ChipOwnProps &
  (
    | ({ onClick?: undefined } & Omit<ComponentProps<'span'>, 'children' | 'onClick'>)
    | Omit<ComponentProps<'button'>, 'children' | 'type'>
  );

export const Chip = ({
  children,
  tone = 'neutral',
  solid = false,
  size = 'md',
  icon,
  iconRight,
  ...native
}: ChipProps): ReactNode => {
  const content = (
    <>
      {icon && <Icon name={icon} {...ICON_LOOK[size]} />}
      {children}
      {iconRight && <Icon name={iconRight} {...ICON_LOOK[size]} />}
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
