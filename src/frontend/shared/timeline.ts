import type { PublicCard } from '../../shared/game';

/**
 * One card colour per last digit of the year, so neighbouring years always differ (a deck from one decade would be one
 * colour by decade). Colours of the design (no red, no steal lime); dark text stays readable on all of them.
 */
const YEAR_COLORS = [
  '#FFD23F',
  '#33C0E4',
  '#FB81B5',
  '#72F175',
  '#B992FF',
  '#FFA43A',
  '#31E1C7',
  '#FBBFE6',
  '#DBC8A6',
  '#A7C2FE',
] as const;

export const yearColor = (year: number): string => YEAR_COLORS[year % YEAR_COLORS.length];

/** The years of the cards on both sides of a gap; null at the ends of the timeline. */
export type GapBounds = { before: number | null; after: number | null };

export const gapBounds = (timeline: readonly PublicCard[], gap: number): GapBounds => ({
  before: timeline[gap - 1]?.year ?? null,
  after: timeline[gap]?.year ?? null,
});
