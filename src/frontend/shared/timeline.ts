// Small helpers of the timeline screens: the decade colour of a card and the years around a gap.
import type { PublicCard } from '../../shared/game';

/** One card colour per decade, like the printed cards (the `DECADE` map of the design files). */
const DECADE_COLORS: Record<number, string> = {
  1960: '#B992FF',
  1970: '#FFA43A',
  1980: '#FF6B9E',
  1990: '#3DDBB0',
  2000: '#FFE15A',
  2010: '#4FC3F7',
  2020: '#B8F15A',
};
/** Colour of the decades the design has no colour for. */
const OTHER_DECADE = '#E8C9A0';
const DECADE = 10;

/**
 * The card colour of a year.
 * @param year - Year of the song.
 * @returns the colour of its decade.
 */
export const decadeColor = (year: number): string => DECADE_COLORS[Math.floor(year / DECADE) * DECADE] ?? OTHER_DECADE;

/** The years of the cards on both sides of a gap; null at the ends of the timeline. */
export type GapBounds = { before: number | null; after: number | null };

/**
 * The years around a gap.
 * @param timeline - Cards sorted by year.
 * @param gap - 0 = before the first card.
 * @returns the bounds.
 */
export const gapBounds = (timeline: readonly PublicCard[], gap: number): GapBounds => ({
  before: timeline[gap - 1]?.year ?? null,
  after: timeline[gap]?.year ?? null,
});
