import type { ReactNode } from 'react';

import type { PublicCard } from '../../../../shared/game';
import { Chip } from '../../../ui/Chip';
import { SongCard } from '../../../ui/SongCard';
import { useTvText } from '../../tvLang';
import { TvTimeline, type TimelinePlace } from '../TvTimeline';
import styles from './RevealMain.module.css';

export type CardRole = 'landed' | 'falling' | 'flying';

export const RevealTimeline = ({
  cards,
  playerName,
}: {
  cards: { card: PublicCard; role?: CardRole }[];
  playerName: string;
}): ReactNode => {
  const t = useTvText();
  const focusPlace = cards.findIndex(({ role }) => role);

  const tagOf = (role?: CardRole): ReactNode => {
    switch (role) {
      case 'landed':
        return (
          <Chip tone="steal" solid size="sm" className={styles.cardTag} data-testid="reveal-tag">
            {playerName}
          </Chip>
        );
      case 'falling':
        return (
          <Chip tone="red" solid size="sm" className={`${styles.cardTag} ${styles.fallsTag}`} data-testid="reveal-tag">
            {t.falls}
          </Chip>
        );
      default:
        return null;
    }
  };

  const places = cards.map(({ card, role }): TimelinePlace => (className) => (
    <SongCard
      card={card}
      className={[className, role && styles[role]].filter(Boolean).join(' ')}
      data-testid={role ? `reveal-card-${role}` : 'tv-card'}
    >
      {tagOf(role)}
    </SongCard>
  ));

  return (
    <TvTimeline
      places={places}
      focusPlace={focusPlace < 0 ? null : focusPlace}
      canCutRow
      data-testid="reveal-timeline"
    />
  );
};
