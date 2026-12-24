import type { ReactNode } from 'react';

import type { PublicCard, PublicPlayer, RevealResult } from '../../../../shared/game';
import { Chip } from '../../../ui/Chip';
import { SongCard } from '../../../ui/SongCard';
import { useTvText } from '../../tvLang';
import { MysteryCard } from '../turn/MysteryCard';
import { ThiefPlaceContent } from '../turn/ThiefPlaceContent';
import { TvTimeline, type TimelinePlace } from '../TvTimeline';
import styles from './RevealMain.module.css';

type CardRole = 'landed' | 'falling' | 'flying';

type RevealPlace = { card: PublicCard; role?: CardRole } | 'missed';

const insertAt = (places: RevealPlace[], position: number, place: RevealPlace): RevealPlace[] => [
  ...places.slice(0, position),
  place,
  ...places.slice(position),
];

/** `stealPosition`: the Position of the Thief, null when nobody made a Steal. */
const revealPlacesOf = (
  timeline: PublicCard[],
  { position, reveal }: RevealResult,
  stealPosition: number | null,
): RevealPlace[] => {
  const { card, outcome, stolenBy } = reveal;
  const isLanded = (i: number) => outcome === 'right' && i === position;
  const places = timeline.map((other, i): RevealPlace => ({ card: other, role: isLanded(i) ? 'landed' : undefined }));

  if (position === null || outcome === 'right') {
    return places;
  }

  if (!stolenBy || stealPosition === null) {
    return insertAt(places, position, { card, role: 'falling' });
  }

  const withStolenCard = insertAt(places, stealPosition, { card, role: 'flying' });

  return insertAt(withStolenCard, position + (stealPosition < position ? 1 : 0), 'missed');
};

/** The Timeline of the Active player with the new card, and the Steal in the Position that the Thief selected. */
export const RevealTimeline = ({
  active,
  players,
  result,
}: {
  active: PublicPlayer;
  players: PublicPlayer[];
  result: RevealResult;
}): ReactNode => {
  const t = useTvText();
  const { position, reveal } = result;
  const steal = reveal.steals.find(({ playerId }) => playerId === (reveal.stolenBy ?? playerId));
  const thief = players.find(({ id }) => id === steal?.playerId);
  const stealPosition = steal && thief ? steal.position : null;
  const revealPlaces = revealPlacesOf(active.timeline, result, stealPosition);
  const focusPlace = revealPlaces.findIndex((place) => place !== 'missed' && place.role);
  const won = !!thief && thief.id === reveal.stolenBy;

  const tagOf = (role?: CardRole): ReactNode => {
    switch (role) {
      case 'landed':
        return (
          <Chip tone="steal" solid size="sm" className={styles.cardTag} data-testid="reveal-tag">
            {active.name}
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
      focusPlace={focusPlace < 0 ? null : focusPlace}
      canCutRow
      thief={
        thief && position !== null && stealPosition !== null
          ? {
              before: stealPosition + (position < stealPosition ? 1 : 0),
              content: <ThiefPlaceContent thief={thief} state={won ? 'won' : 'missed'} />,
              joinsNext: won,
            }
          : undefined
      }
      data-testid="reveal-timeline"
    />
  );
};
