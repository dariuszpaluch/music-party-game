import type { CSSProperties, ReactNode } from 'react';

import type { Dictionary } from '../../shared/i18n';
import { medalOf } from '../../shared/medal';
import type { Row } from '../../shared/standingRows';
import { Record as LedRecord } from '../../ui/Record';
import styles from './PhoneEnd.module.css';

const LETTER_START_S = 0.55;
const LETTER_STEP_S = 0.06;

const Letters = ({ text }: { text: string }): ReactNode => (
  <span aria-hidden="true">
    {Array.from(text, (ch, i) => (
      <span
        key={i}
        className={styles.letter}
        style={{ '--d': `${(LETTER_START_S + i * LETTER_STEP_S + (i % 3) * 0.05).toFixed(2)}s` } as CSSProperties}
      >
        {ch}
      </span>
    ))}
  </span>
);

const heroSubOf = (t: Dictionary, place: number, medal: ReturnType<typeof medalOf>): string => {
  if (place === 1) {
    return t.endHero.winner.sub;
  }

  return medal ? t.endHero.top3.sub : t.endHero.other.sub;
};

export const Hero = ({ t, player, place }: { t: Dictionary; player: Row['player']; place: number }): ReactNode => {
  const medal = medalOf(place);
  const sub = heroSubOf(t, place, medal);
  const title = place === 1 ? t.endHero.winner.title : t.endPhonePlace(place);

  return (
    <div
      className={`${styles.hero} ${styles[medal ?? 'black']}`}
      data-testid="phone-end-hero"
      data-medal={medal ?? 'none'}
    >
      <span className={styles.record}>
        <LedRecord size={104} tone={medal ?? 'black'} player={player} />
      </span>
      <div className={styles.heroText}>
        <span className={styles.tag} data-testid="phone-end-tag">
          {medal ? t.endAwards[medal] : t.endYourRecord}
        </span>
        <h1 className={styles.heroTitle} aria-label={title} data-testid="phone-end-title">
          <Letters text={title} />
        </h1>
        <span className={styles.heroSub}>{sub}</span>
      </div>
    </div>
  );
};
