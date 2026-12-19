import type { PublicCard, RevealView } from '../../shared/game';
import type { PositionBounds } from './timeline';

export type RevealKind = 'hit' | 'miss' | 'stolen';

/** A turn that ran out of time or was ended by the host has no show (the card just drops). */
export const revealKind = ({ outcome, stolenBy }: Pick<RevealView, 'outcome' | 'stolenBy'>): RevealKind | null => {
  if (stolenBy) {
    return 'stolen';
  }

  if (outcome === 'right') {
    return 'hit';
  }

  return outcome === 'wrong' ? 'miss' : null;
};

export const rightPositionBounds = (timeline: readonly Pick<PublicCard, 'year'>[], year: number): PositionBounds => ({
  before: timeline.filter((card) => card.year <= year).at(-1)?.year ?? null,
  after: timeline.find((card) => card.year > year)?.year ?? null,
});
