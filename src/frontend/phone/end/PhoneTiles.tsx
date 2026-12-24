import type { CSSProperties, ReactNode } from 'react';

import { MAX_TOKENS, type PublicPlayer } from '../../../shared/game';
import type { Dictionary } from '../../shared/i18n';
import { YearFill } from '../../ui/SongCard';
import { Tokens } from '../../ui/Tokens';
import styles from './PhoneTiles.module.css';

export const PhoneTiles = ({
  t,
  me,
  target,
  lit = false,
}: {
  t: Dictionary;
  me: PublicPlayer;
  target: number;
  lit?: boolean;
}): ReactNode => {
  const cards = me.timeline.length;
  const bars = Math.max(target, cards);

  return (
    <div className={styles.tiles} data-testid="phone-tiles">
      <div className={styles.tile} data-testid="tile-tokens" aria-label={t.tokensOf(me.tokens, MAX_TOKENS)}>
        <div className={styles.head}>
          <span className={styles.label}>{t.tokensTile}</span>
          <span className={`${styles.value} ${styles.yellow}`} data-testid="tokens-value">
            {me.tokens}
            <span className={styles.max}> / {MAX_TOKENS}</span>
          </span>
        </div>
        <Tokens count={me.tokens} size="lg" lang={t.lang} />
      </div>
      <div className={styles.tile} data-testid="tile-cards" aria-label={t.cardsOf(cards, target)}>
        <div className={styles.head}>
          <span className={styles.label}>{t.cardsTile}</span>
          <span className={styles.value} data-testid="cards-value">
            {cards}
            <span className={styles.max}> / {target}</span>
          </span>
        </div>
        <div className={styles.bars} style={{ '--bars': bars } as CSSProperties} data-testid="cards-bars">
          {Array.from({ length: bars }, (_, i) => (
            <span
              key={i}
              className={`${styles.bar} ${lit && me.timeline[i] ? styles.bulb : ''}`}
              style={lit ? ({ '--d': `${(1 + i * 0.09).toFixed(2)}s` } as CSSProperties) : undefined}
            >
              {me.timeline[i] && <YearFill year={me.timeline[i].year} />}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};
