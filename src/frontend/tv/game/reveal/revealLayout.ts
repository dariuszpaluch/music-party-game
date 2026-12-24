import type { PublicCard, PublicPlayer, RevealResult } from '../../../../shared/game';

export type CardRole = 'landed' | 'falling' | 'flying';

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

/**
 * The places of the Timeline at the Reveal. `focusPlace`: the new card, `missedPlace`: the grey "?" card, null when there
 * is none. `thief.before`: the index of the place after the Thief's place.
 */
export type RevealLayout = {
  places: RevealPlace[];
  focusPlace: number | null;
  missedPlace: number | null;
  thief?: { player: PublicPlayer; before: number; won: boolean };
};

const indexOrNull = (index: number): number | null => (index < 0 ? null : index);

export const revealLayoutOf = (active: PublicPlayer, players: PublicPlayer[], result: RevealResult): RevealLayout => {
  const { position, reveal } = result;
  const steal = reveal.steals.find(({ playerId }) => playerId === (reveal.stolenBy ?? playerId));
  const player = players.find(({ id }) => id === steal?.playerId);
  const places = revealPlacesOf(active.timeline, result, steal && player ? steal.position : null);

  return {
    places,
    focusPlace: indexOrNull(places.findIndex((place) => place !== 'missed' && place.role)),
    missedPlace: indexOrNull(places.indexOf('missed')),
    thief:
      steal && player && position !== null
        ? {
            player,
            before: steal.position + (position < steal.position ? 1 : 0),
            won: player.id === reveal.stolenBy,
          }
        : undefined,
  };
};
