import type { ReactNode } from 'react';

import type { PublicCard } from '../../shared/game';
import { YearFill } from '../ui/SongCard';
import styles from './Timeline.module.css';

/**
 * One year card as a row (docs/mockups/Phone-Turn.dc.html).
 * @param props - The card; `fresh` marks the card that just landed.
 * @returns the row.
 */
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

/**
 * The cards of my timeline, read-only (`data-testid="my-timeline"`).
 * @param props - The cards and the index of a card that just landed.
 * @returns the list.
 */
export const TimelineCards = ({ cards, fresh }: { cards: PublicCard[]; fresh?: number }): ReactNode => (
  <div className={styles.timeline} data-testid="my-timeline">
    {cards.map((card, i) => (
      <CardRow key={i} card={card} fresh={i === fresh} />
    ))}
  </div>
);

/**
 * A read-only timeline with its title.
 * @param props - Title, the cards and the index of a card that just landed.
 * @returns the section.
 */
export const Timeline = ({
  title,
  cards,
  fresh,
}: {
  title: string;
  cards: PublicCard[];
  fresh?: number;
}): ReactNode => (
  <section className={styles.mine} aria-label={title}>
    <h2 className={styles.mineTitle}>{title}</h2>
    <TimelineCards cards={cards} fresh={fresh} />
  </section>
);
