import type { ReactNode } from 'react';

import type { PublicCard } from '../../../../shared/game';
import { yearColor } from '../../../shared/timeline';
import { Icon } from '../../../ui/Icon';
import { useTvText } from '../../tvLang';
import { CoverCredit } from './CoverCredit';
import styles from './RevealMain.module.css';

export const RevealSong = ({
  card,
  cover,
  spotifyId,
}: {
  card: PublicCard;
  cover: string | null;
  spotifyId: string | null;
}): ReactNode => {
  const t = useTvText();

  return (
    <div className={styles.song} style={{ background: yearColor(card.year) }}>
      <div className={styles.cover}>
        {cover ? (
          <>
            <img src={cover} alt={t.coverAlt(card.title)} data-testid="reveal-cover" />
            <CoverCredit cover={cover} spotifyId={spotifyId} />
          </>
        ) : (
          <>
            <Icon name="disc" size={40} strokeWidth={1.5} />
            <span>{t.coverPlaceholder}</span>
          </>
        )}
      </div>
      <div className={styles.songText}>
        <span className={styles.artist} data-testid="reveal-artist">
          {card.artist}
        </span>
        <span className={styles.year} data-testid="reveal-year">
          {card.year}
        </span>
        <h2 className={styles.title} data-testid="reveal-title">
          {card.title}
        </h2>
      </div>
    </div>
  );
};
