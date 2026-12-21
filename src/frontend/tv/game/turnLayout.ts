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

type GrowingSize = Exclude<MarkSize, 'xxs'>;

const BIGGEST_FIRST: readonly GrowingSize[] = ['md', 'sm', 'xs'];

/** Card sizes for the Timeline with the Position buttons the host clicks; `TvTimeline` draws every other Timeline. */
const LIMITS: Record<ScreenTier, Partial<Record<GrowingSize, number>>> = {
  tall: { md: 11, sm: 18, xs: Infinity },
  mid: { md: 3, sm: 6, xs: 6 },
  low: { md: 3, sm: 5, xs: 5 },
};

/** `places` counts the "?" card and each steal card too. A size missing from the limits never fits that screen. */
export const cardSizeOf = (places: number, tier: ScreenTier): MarkSize => {
  const limits = LIMITS[tier];

  return (
    BIGGEST_FIRST.find((size) => {
      const limit = limits[size];

      return limit !== undefined && places <= limit;
    }) ?? 'xxs'
  );
};
