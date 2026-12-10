// Helpers of the end screens: who stands on the podium, how the places look and how much confetti a place gets.

/** Medal colours of the places 1, 2 and 3. */
export const MEDAL_COLORS = ['#FFD23F', '#D6D1DC', '#E0995A'] as const;

/** The three looks of the phone's hero card. */
export type HeroKind = 'winner' | 'podium' | 'other';

/** What falls on the phone of one place: how many pieces, how fast, whether they sway, and what they look like. */
export type ConfettiPlan = {
  count: number;
  seconds: number;
  sway: boolean;
  colors: readonly string[];
  shapes: readonly ('rect' | 'star' | 'dot')[];
};

const CONFETTI: Record<1 | 2 | 3, ConfettiPlan> = {
  1: {
    count: 22,
    seconds: 3,
    sway: false,
    colors: ['#FFD23F', '#FFE79A', '#FF6B9E', '#4FC3F7', '#B8F15A', '#FFD23F', '#B992FF', '#FFA43A'],
    shapes: ['rect', 'star', 'rect', 'dot', 'star'],
  },
  2: {
    count: 14,
    seconds: 4.2,
    sway: true,
    colors: ['#D6D1DC', '#F4F1EA', '#A9B4C8', '#E8EDF5'],
    shapes: ['rect', 'dot', 'rect'],
  },
  3: {
    count: 8,
    seconds: 5,
    sway: true,
    colors: ['#E0995A', '#C77B3E', '#F0B884'],
    shapes: ['rect'],
  },
};

/**
 * The podium: the first three rows of the ranking, laid out left to right as 2nd, 1st, 3rd (the TV order). A shared
 * place (1, 1, 3) keeps its real number, so two rows can have the same one. Fewer than three players give fewer blocks.
 * @param rows - The ranking, best first.
 * @returns up to three rows in the order of the blocks on screen.
 */
export const podiumSlots = <T>(rows: readonly T[]): T[] => {
  const [first, second, third] = rows;
  return [second, first, third].filter((row): row is T => row !== undefined);
};

/**
 * Which hero card a place gets on the phone.
 * @param place - The real place (a shared place counts as its number).
 * @returns `winner` for 1st, `podium` for 2nd and 3rd, `other` below.
 */
export const heroKind = (place: number): HeroKind => (place === 1 ? 'winner' : place <= 3 ? 'podium' : 'other');

/**
 * The tier of a block or a medal: places below 3rd look like 3rd.
 * @param place - The real place.
 * @returns 1, 2 or 3.
 */
export const tierOf = (place: number): 1 | 2 | 3 => (place <= 1 ? 1 : place === 2 ? 2 : 3);

/**
 * The confetti of a place: the most for 1st, less for 2nd and 3rd, none below.
 * @param place - The real place.
 * @returns the plan, or null for no confetti.
 */
export const confettiFor = (place: number): ConfettiPlan | null =>
  place >= 1 && place <= 3 ? CONFETTI[tierOf(place)] : null;
