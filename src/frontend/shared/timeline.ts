import type { PublicCard } from '../../shared/game';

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

/** The years of the cards on both sides of a Position; null at the ends of the timeline. */
export type PositionBounds = { before: number | null; after: number | null };

export const positionBounds = (timeline: readonly PublicCard[], position: number): PositionBounds => ({
  before: timeline[position - 1]?.year ?? null,
  after: timeline[position]?.year ?? null,
});
