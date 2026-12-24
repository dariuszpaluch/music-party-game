import type { ReactNode } from 'react';

import type { PublicCard } from '../../shared/game';
import { CardRow } from './CardRow';
import styles from './CardRow.module.css';

export const TimelineCards = ({ cards, fresh }: { cards: PublicCard[]; fresh?: number }): ReactNode => (
  <div className={styles.timeline} data-testid="my-timeline">
    {cards.map((card, i) => (
      <CardRow key={i} card={card} fresh={i === fresh} />
    ))}
  </div>
);
