import type { ComponentProps, CSSProperties, ReactNode } from 'react';

import styles from './CollectionTile.module.css';
import { Icon, type IconName } from './Icon';

export type CollectionTileProps = Omit<ComponentProps<'button'>, 'children'> & {
  name: ReactNode;
  sub: ReactNode;
  icon: IconName;
  color: string;
  on: boolean;
  /** Shows a teal check on the cover. Its tooltip and its name for a screen reader. */
  badgeLabel?: string;
};

export const CollectionTile = ({
  name,
  sub,
  icon,
  color,
  on,
  badgeLabel,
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
    <span className={styles.cover}>
      <Icon name={icon} size={28} />
      {badgeLabel && (
        <span className={styles.badge} role="img" aria-label={badgeLabel} title={badgeLabel}>
          <Icon name="check" size={12} strokeWidth={4} />
        </span>
      )}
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
