import type { ComponentProps, CSSProperties, ReactNode } from 'react';

import styles from './DeckTile.module.css';
import { Icon, type IconName } from './Icon';

export type DeckTileProps = Omit<ComponentProps<'button'>, 'children'> & {
  name: ReactNode;
  /** The line under it: the song count, or why it cannot be picked. */
  sub: ReactNode;
  icon: IconName;
  /** The colour of the tile (any CSS colour). */
  color: string;
  /** Picked: a lit yellow tube and a tick. */
  on: boolean;
};

export const DeckTile = ({ name, sub, icon, color, on, className, style, ...rest }: DeckTileProps): ReactNode => (
  <button
    type="button"
    {...rest}
    aria-pressed={on}
    className={[styles.deck, className].filter(Boolean).join(' ')}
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
