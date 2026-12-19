import type { ComponentProps, CSSProperties, ReactNode } from 'react';

import styles from './CollectionTile.module.css';
import { Icon, type IconName } from './Icon';

export type CollectionTileProps = Omit<ComponentProps<'button'>, 'children'> & {
  name: ReactNode;
  sub: ReactNode;
  icon: IconName;
  color: string;
  on: boolean;
};

export const CollectionTile = ({
  name,
  sub,
  icon,
  color,
  on,
  className,
  style,
  ...rest
}: CollectionTileProps): ReactNode => (
  <button
    type="button"
    {...rest}
    aria-pressed={on}
    className={[styles.collection, className].filter(Boolean).join(' ')}
    style={{ ...style, '--cover': color } as CSSProperties}
  >
    <span className={styles.cover} aria-hidden="true">
      <Icon name={icon} size={28} />
    </span>
    <span className={styles.text}>
      <span className={styles.name}>{name}</span>
      <span className={styles.sub}>{sub}</span>
    </span>
    <span className={styles.check} aria-hidden="true">
      <Icon name="check" size={14} strokeWidth={3.5} />
    </span>
  </button>
);
