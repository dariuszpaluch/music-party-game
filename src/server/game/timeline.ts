import type { Card } from './state';

/** Ported from Needledrop (MIT): `slotFits` in public/game.js. */
export const placementIsRight = (timeline: readonly { year: number }[], position: number, year: number): boolean => {
  const before = timeline[position - 1];
  const after = timeline[position];

  return (!before || before.year <= year) && (!after || year <= after.year);
};

/** A card goes after the cards of the same year. Ported from Needledrop (MIT): `insertSorted` in public/game.js. */
export const insertSorted = <T extends { year: number }>(timeline: readonly T[], card: T): T[] => {
  const index = timeline.findIndex((other) => other.year > card.year);
  const at = index === -1 ? timeline.length : index;

  return [...timeline.slice(0, at), card, ...timeline.slice(at)];
};

/** Puts the card exactly at `position`, also between cards of the same year. For a Position that is right. */
export const insertAt = (timeline: readonly Card[], position: number, card: Card): Card[] => [
  ...timeline.slice(0, position),
  card,
  ...timeline.slice(position),
];

/** Also true between two Cards of the same year, where `positionsOf` has no Position. */
export const isOnTimeline = (timeline: readonly unknown[], position: number): boolean =>
  Number.isInteger(position) && position >= 0 && position <= timeline.length;
