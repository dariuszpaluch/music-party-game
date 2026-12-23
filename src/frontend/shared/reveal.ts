import type { AnsweredRevealView, PublicCard } from '../../shared/game';
import type { PositionBounds } from './timeline';

export type RevealKind = 'hit' | 'miss' | 'stolen';

export const revealKind = ({ outcome, stolenBy }: Pick<AnsweredRevealView, 'outcome' | 'stolenBy'>): RevealKind => {
  if (stolenBy) {
    return 'stolen';
  }

  return outcome === 'right' ? 'hit' : 'miss';
};

export const rightPositionBounds = (timeline: readonly Pick<PublicCard, 'year'>[], year: number): PositionBounds => ({
  before: timeline.filter((card) => card.year <= year).at(-1)?.year ?? null,
  after: timeline.find((card) => card.year > year)?.year ?? null,
});
