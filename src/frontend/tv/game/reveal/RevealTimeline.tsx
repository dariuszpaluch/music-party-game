import type { ReactNode } from 'react';

import type { PublicPlayer } from '../../../../shared/game';
import { PlayerAvatar } from '../../../shared/PlayerAvatar';
import { Chip } from '../../../ui/Chip';
import { SongCard } from '../../../ui/SongCard';
import { useTvText } from '../../tvLang';
import type { TimelineRows } from '../timelineRows';
import { MysteryCard } from '../turn/MysteryCard';
import { ThiefPlaceContent } from '../turn/ThiefPlaceContent';
import { TvTimeline, type TimelinePlace } from '../TvTimeline';
import type { CardRole, RevealLayout } from './revealLayout';
import styles from './RevealMain.module.css';

/** The Timeline of the Active player with the new card, and the Steal in the Position that the Thief selected. */
export const RevealTimeline = ({
  active,
  layout: { places: revealPlaces, focusPlace, thief },
  rows,
}: {
  active: PublicPlayer;
  layout: RevealLayout;
  rows: TimelineRows;
}): ReactNode => {
  const t = useTvText();

  const avatar = <PlayerAvatar avatar={active.avatar} className={styles.tagAvatar} />;

  const tagOf = (role?: CardRole): ReactNode => {
    switch (role) {
      case 'landed':
        return (
          <Chip tone="steal" solid size="sm" className={styles.cardTag} data-testid="reveal-tag">
            {avatar}
            <span className={styles.tagText}>{active.name}</span>
          </Chip>
        );
      case 'falling':
        return (
          <Chip tone="red" solid size="sm" className={`${styles.cardTag} ${styles.fallsTag}`} data-testid="reveal-tag">
            {avatar}
            <span className={styles.tagText}>{t.falls}</span>
          </Chip>
        );
      default:
        return null;
    }
  };

  const places = revealPlaces.map((place): TimelinePlace => (className) => {
    if (place === 'missed') {
      return <MysteryCard player={active} state="missed" className={className} />;
    }

    const { card, role } = place;

    return (
      <SongCard
        card={card}
        className={[className, role && styles[role]].filter(Boolean).join(' ')}
        data-testid={role ? `reveal-card-${role}` : 'tv-card'}
      >
        {tagOf(role)}
      </SongCard>
    );
  });

  return (
    <TvTimeline
      places={places}
      rows={rows}
      focusPlace={focusPlace}
      canCutRow
      thief={
        thief && {
          before: thief.before,
          content: <ThiefPlaceContent thief={thief.player} state={thief.won ? 'won' : 'missed'} />,
          joinsNext: thief.won,
        }
      }
      data-testid="reveal-timeline"
    />
  );
};
