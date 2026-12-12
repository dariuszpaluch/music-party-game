import type { MarkSize } from './TimelineMarks';

/** Screen heights: above 900 px a 1080p TV, up to 780 px a small laptop (1280x720), between them the 1440x810 canvas. */
export const TALL_SCREEN = '(min-height: 901px)';
export const LOW_SCREEN = '(max-height: 780px)';

/** A 1080p TV is `tall`, a laptop like the 1440x810 canvas is `mid`, a small laptop (1280x720) is `low`. */
export type ScreenTier = 'tall' | 'mid' | 'low';

/**
 * Most places per card size: [big cards, middle cards, small cards]; more places get the smallest cards. A big card
 * fills one row on a laptop. `tall` and `mid` hold two rows of 16 places (target 15: 14 cards, the "?" card and a steal
 * card); a `low` screen holds one row of the middle cards and two of the smallest. A turn without a phone has a slot
 * of its own between the cards and the host panel under them, so on a laptop it skips the small cards: the smallest
 * ones keep 15 places in two rows without scrolling.
 */
const LIMITS = {
  phone: { tall: [16, 22, Infinity], mid: [5, 16, Infinity], low: [5, 7, Infinity] },
  host: { tall: [12, 22, Infinity], mid: [3, 14, 14], low: [3, 6, 6] },
} as const;

/**
 * The size of the cards of the turn timeline. The timeline always stays in its box, so more places mean smaller cards.
 * The "?" card and each steal card take a place too.
 * @param places - Cards, the "?" card and the steal cards on the timeline.
 * @param tier - How much room the screen has.
 * @param withSlots - The host clicks the gaps (a turn without a phone): a slot sits between the cards.
 * @returns the size, the same for every card, the "?" card and the steal cards.
 */
export const cardSizeOf = (places: number, tier: ScreenTier, withSlots = false): MarkSize => {
  const [big, middle, small] = LIMITS[withSlots ? 'host' : 'phone'][tier];
  if (places <= big) return 'md';
  if (places <= middle) return 'sm';
  return places <= small ? 'xs' : 'xxs';
};
