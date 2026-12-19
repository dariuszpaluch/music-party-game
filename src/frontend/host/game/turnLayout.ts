import type { MarkSize } from './TimelineMarks';

export const TALL_SCREEN = '(min-height: 901px)';
export const LOW_SCREEN = '(max-height: 780px)';

export type ScreenTier = 'tall' | 'mid' | 'low';

export const screenTierOf = ({ tall, low }: { tall: boolean; low: boolean }): ScreenTier => {
  if (tall) {
    return 'tall';
  }

  return low ? 'low' : 'mid';
};

const LIMITS = {
  phone: { tall: [16, 22, Infinity], mid: [5, 16, Infinity], low: [5, 7, Infinity] },
  host: { tall: [12, 22, Infinity], mid: [3, 14, 14], low: [3, 6, 6] },
} as const;

/** `places` counts the "?" card and each steal card too. */
export const cardSizeOf = (places: number, tier: ScreenTier, withPositions = false): MarkSize => {
  const [big, middle, small] = LIMITS[withPositions ? 'host' : 'phone'][tier];

  if (places <= big) {
    return 'md';
  }

  if (places <= middle) {
    return 'sm';
  }

  return places <= small ? 'xs' : 'xxs';
};
