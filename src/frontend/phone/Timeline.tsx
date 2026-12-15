import type { ReactNode } from 'react';

import type { PublicCard } from '../../shared/game';
import { YearFill } from '../ui/SongCard';
import styles from './Timeline.module.css';

export const CardRow = ({ card, fresh = false }: { card: PublicCard; fresh?: boolean }): ReactNode => (
  <div className={fresh ? `${styles.card} ${styles.fresh}` : styles.card} data-testid="phone-card">
    <span className={styles.year}>{card.year}</span>
    <span className={styles.song}>
      <span className={styles.title}>{card.title}</span>
      <span className={styles.artist}>{card.artist}</span>
    </span>
    <YearFill year={card.year} radius={12} className={styles.yearFill} />
  </div>
);

export const TimelineCards = ({ cards, fresh }: { cards: PublicCard[]; fresh?: number }): ReactNode => (
  <div className={styles.timeline} data-testid="my-timeline">
    {cards.map((card, i) => (
      <CardRow key={i} card={card} fresh={i === fresh} />
    ))}
  </div>
);
