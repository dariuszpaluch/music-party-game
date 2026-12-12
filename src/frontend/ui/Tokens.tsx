import type { ReactNode } from 'react';

import { MAX_TOKENS } from '../../shared/game';
import { DICTIONARY, type Lang } from '../shared/i18n';
import styles from './Tokens.module.css';

export type TokensProps = {
  /** Tokens held. */
  count: number;
  /** Slots drawn (default 5). */
  max?: number;
  /** sm 12 px, md 16 px (TV), lg 18 px (phone). */
  size?: 'sm' | 'md' | 'lg';
  /** Tokens being paid right now: lit after the kept ones, with `spendClassName` (the screen's animation). */
  spend?: number;
  spendClassName?: string;
  /** Language of the screen-reader text (the TV is Polish). */
  lang?: Lang;
  className?: string;
};

/**
 * A player's tokens (canvas `UI-Tokens`, `DS-Tokens`) as tiny LED records: lit yellow for each token held, an unlit
 * ring up to the maximum. Screen readers get "2 z 5 żetonów".
 * @param props - Tokens held, slots, size, the tokens being paid and the language.
 * @returns the row of tokens.
 */
export const Tokens = ({
  count,
  max = MAX_TOKENS,
  size = 'md',
  spend = 0,
  spendClassName,
  lang = 'pl',
  className,
}: TokensProps): ReactNode => {
  const held = Math.min(count, max);
  return (
    <span
      className={[styles.tokens, styles[size], className].filter(Boolean).join(' ')}
      role="img"
      aria-label={DICTIONARY[lang].tokensOf(held, max)}
    >
      {Array.from({ length: max }, (_, i) => (
        <span
          key={i}
          className={
            i < held
              ? styles.token
              : i < held + spend
                ? [styles.token, spendClassName].filter(Boolean).join(' ')
                : styles.empty
          }
        />
      ))}
    </span>
  );
};
