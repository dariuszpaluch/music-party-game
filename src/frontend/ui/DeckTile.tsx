import type { ComponentProps, CSSProperties, ReactNode } from 'react';

import styles from './DeckTile.module.css';
import { Icon, type IconName } from './Icon';

export type DeckTileProps = Omit<ComponentProps<'button'>, 'children'> & {
  /** The deck's name. */
  name: ReactNode;
  /** The line under it: the song count, or why it cannot be picked. */
  sub: ReactNode;
  /** The genre icon on the tile. */
  icon: IconName;
  /** The colour of the tile (any CSS colour). */
  color: string;
  /** Picked: a lit yellow tube and a tick. */
  on: boolean;
};

/**
 * A song deck to pick before the game (canvas `UI-DeckTile`, `DS-DeckTiles`): a colour tile with a genre icon, the
 * name, the song count and a tick. A picked deck glows like a lit jukebox tube; an unpicked one stays matte. A toggle
 * button (`aria-pressed`); native button props pass through.
 * @param props - Name, line under it, icon, tile colour, the picked state and native button props.
 * @returns the `<button>`.
 */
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
