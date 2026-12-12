import type { RevealKind } from '../../shared/reveal';
import { NEON_DURATION_S } from '../../ui/NeonSign';

/** The show of every kind stays within this many seconds (the room waits for the summary). */
export const MAX_SHOW_S = 7;
/** The last sign stays lit this long before the show closes itself. */
const HOLD_S = 0.6;
const SCENE_FADE_S = 0.4;
const FLY_S = 0.9;
const BADGE_S = 0.55;

/** Seconds from the start of the show. The card flips first (0.4 - 1.4 s), then the signs strike on. */
export const REVEAL_AT_S = {
  /** TRAFIONE! or PUDŁO. */
  verdictSign: 1.5,
  /** KRADZIEŻ! under the missed card. */
  stealSign: 2.1,
  /** The first scene fades out once KRADZIEŻ! is lit. */
  sceneOut: 4,
  /** The thief scene fades in, a little before the thief appears. */
  sceneIn: 4.1,
  /** The thief, his name and the KRADNIE! tube. */
  thief: 4.3,
  /** The card flies to the thief. */
  fly: 4.8,
  /** The "+1 karta" badge, when the card has landed. */
  badge: 5.7,
} as const;

/**
 * How long the show of each kind plays on the TV before the turn summary: from the last sign or badge, plus a hold.
 * "Dalej" closes it at once.
 */
export const REVEAL_SHOW_MS: Record<RevealKind, number> = {
  hit: Math.round((REVEAL_AT_S.verdictSign + NEON_DURATION_S.normal + HOLD_S) * 1000),
  miss: Math.round((REVEAL_AT_S.verdictSign + NEON_DURATION_S.broken + HOLD_S) * 1000),
  stolen: Math.round((Math.max(REVEAL_AT_S.thief + NEON_DURATION_S.tube, REVEAL_AT_S.badge + BADGE_S) + HOLD_S) * 1000),
};

/** Under reduced motion the signs are lit at once and there is no scene to wait for: one short time for every kind. */
export const REVEAL_STILL_MS = 4000;

/** CSS custom properties that give the stylesheet the same seconds. */
export const REVEAL_CSS_VARS = {
  '--sign-at': `${REVEAL_AT_S.verdictSign}s`,
  '--scene-out': `${REVEAL_AT_S.sceneOut}s`,
  '--scene-in': `${REVEAL_AT_S.sceneIn}s`,
  '--scene-fade': `${SCENE_FADE_S}s`,
  '--thief-at': `${REVEAL_AT_S.thief}s`,
  '--fly-at': `${REVEAL_AT_S.fly}s`,
  '--fly-for': `${FLY_S}s`,
  '--badge-at': `${REVEAL_AT_S.badge}s`,
} as const;
