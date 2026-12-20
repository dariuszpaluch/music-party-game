import type { RevealView } from '../../../shared/game';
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

/**
 * What takes room from the timeline: `positions` the Position buttons the host clicks (with or without the host panel),
 * `hostPanel` the host panel with no Position buttons, `tightReveal` the steal result or a long typed answer of a reveal.
 */
export type TimelineLayout = 'turn' | 'positions' | 'hostPanel' | 'reveal' | 'tightReveal';

export type RevealLayout = Extract<TimelineLayout, 'reveal' | 'tightReveal'>;

const LONG_ANSWER_LENGTH = 60;

export const revealLayoutOf = ({ steals, answer }: RevealView): RevealLayout => {
  if (steals.length > 0) {
    return 'tightReveal';
  }

  return answer && answer.title.length + answer.artist.length > LONG_ANSWER_LENGTH ? 'tightReveal' : 'reveal';
};

type GrowingSize = Exclude<MarkSize, 'xxs'>;

const BIGGEST_FIRST: readonly GrowingSize[] = ['md', 'sm', 'xs'];

const LIMITS: Record<TimelineLayout, Record<ScreenTier, Partial<Record<GrowingSize, number>>>> = {
  turn: {
    tall: { md: 16, sm: 22, xs: Infinity },
    mid: { md: 5, sm: 16, xs: Infinity },
    low: { md: 5, sm: 7, xs: Infinity },
  },
  positions: { tall: { md: 11, sm: 18, xs: Infinity }, mid: { md: 3, sm: 6, xs: 6 }, low: { md: 3, sm: 5, xs: 5 } },
  hostPanel: { tall: { md: 16, sm: 22, xs: Infinity }, mid: { md: 5, sm: 8, xs: 9 }, low: { md: 4, sm: 7, xs: 8 } },
  reveal: { tall: { md: 16, sm: 22, xs: Infinity }, mid: { md: 5, sm: 8, xs: 18 }, low: { md: 4, sm: 7, xs: 8 } },
  tightReveal: { tall: { md: 16, sm: 22, xs: Infinity }, mid: { md: 5, sm: 8, xs: 9 }, low: { xs: 8 } },
};

/** `places` counts the "?" card and each steal card too. A size missing from the limits never fits that layout. */
export const cardSizeOf = (places: number, tier: ScreenTier, layout: TimelineLayout): MarkSize => {
  const limits = LIMITS[layout][tier];

  return (
    BIGGEST_FIRST.find((size) => {
      const limit = limits[size];

      return limit !== undefined && places <= limit;
    }) ?? 'xxs'
  );
};
