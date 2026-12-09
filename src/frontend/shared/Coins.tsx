import type { ReactNode } from 'react';

import { MAX_TOKENS } from '../../shared/game';
import styles from './Coins.module.css';

/**
 * The token slots of a player: yellow coins for the tokens held, empty rings up to the maximum.
 * @param props - Tokens held and the coin size in px (14 on the TV, 18 on the phone).
 * @returns the row of coins.
 */
export const Coins = ({ count, size }: { count: number; size: number }): ReactNode => (
  <span className={styles.coins} style={{ gap: size > 14 ? 6 : 4 }} data-testid="coins" data-count={count}>
    {Array.from({ length: MAX_TOKENS }, (_, i) => (
      <span key={i} className={i < count ? styles.coin : styles.empty} style={{ width: size, height: size }} />
    ))}
  </span>
);
