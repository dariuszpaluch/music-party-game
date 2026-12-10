// Helpers of the reveal: which show the TV plays and where the song belonged on a timeline.
import type { PublicCard, RevealView } from '../../shared/game';
import type { GapBounds } from './timeline';

/** The three shows of the reveal on the TV. */
export type RevealKind = 'hit' | 'miss' | 'stolen';

/** How long the show of each kind plays on the TV before the turn summary. */
export const REVEAL_SHOW_MS: Record<RevealKind, number> = { hit: 4_000, miss: 4_200, stolen: 6_600 };

/**
 * Which show the reveal gets. A turn that ran out of time or was ended by the host has no show (the card just drops).
 * @param reveal - The outcome and the steal winner of the turn.
 * @returns the kind, or null when the TV goes straight to the summary.
 */
export const revealKind = ({ outcome, stolenBy }: Pick<RevealView, 'outcome' | 'stolenBy'>): RevealKind | null => {
  if (stolenBy) return 'stolen';
  if (outcome === 'right') return 'hit';
  return outcome === 'wrong' ? 'miss' : null;
};

/**
 * The cards around the place where a song of a year belongs.
 * @param timeline - Cards sorted by year (without the song).
 * @param year - Year of the song.
 * @returns the years before and after the right place; a card of the same year counts as before.
 */
export const rightGapBounds = (timeline: readonly Pick<PublicCard, 'year'>[], year: number): GapBounds => ({
  before: timeline.filter((card) => card.year <= year).at(-1)?.year ?? null,
  after: timeline.find((card) => card.year > year)?.year ?? null,
});
