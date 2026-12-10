import type { ReactNode } from 'react';

import type { PublicPlayer } from '../../shared/game';
import { PlayerAvatar } from './PlayerAvatar';
import styles from './PlayerChip.module.css';

/**
 * A player's name with their colour dot.
 * @param props - The player; `tv` for the bigger host version.
 * @returns the chip.
 */
export const PlayerChip = ({ player, tv = false }: { player: PublicPlayer; tv?: boolean }): ReactNode => (
  <li className={tv ? `${styles.chip} ${styles.tv}` : styles.chip} data-testid="player-chip" data-player-id={player.id}>
    <PlayerAvatar avatar={player.avatar} className={styles.avatar} />
    {player.name}
  </li>
);
