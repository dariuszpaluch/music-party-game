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
 * `hostPanel` the host panel with no Position buttons, `tightReveal` the steal result or the verdict buttons of a reveal.
 */
export type TimelineLayout = 'turn' | 'positions' | 'hostPanel' | 'reveal' | 'tightReveal';

const LIMITS = {
  turn: { tall: [16, 22, Infinity], mid: [5, 16, Infinity], low: [5, 7, Infinity] },
  positions: { tall: [12, 22, Infinity], mid: [3, 6, 6], low: [3, 5, 5] },
  hostPanel: { tall: [16, 22, Infinity], mid: [5, 8, 9], low: [4, 7, 8] },
  reveal: { tall: [16, 22, Infinity], mid: [5, 8, 18], low: [4, 7, 8] },
  tightReveal: { tall: [16, 22, Infinity], mid: [5, 8, 9], low: [0, 0, 0] },
} as const;

/** `places` counts the "?" card and each steal card too. */
export const cardSizeOf = (places: number, tier: ScreenTier, layout: TimelineLayout): MarkSize => {
  const [big, middle, small] = LIMITS[layout][tier];

  if (places <= big) {
    return 'md';
  }

  if (places <= middle) {
    return 'sm';
  }

  return places <= small ? 'xs' : 'xxs';
};
