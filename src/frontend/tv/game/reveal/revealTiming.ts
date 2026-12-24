import type { RevealKind } from '../../../shared/reveal';
import { NEON_DURATION_S } from '../../../ui/NeonSign';

export const MAX_SHOW_S = 7;
const HOLD_S = 0.6;
const SCENE_FADE_S = 0.4;
const FLY_S = 0.9;
const BADGE_S = 0.55;

export const REVEAL_AT_S = {
  verdictSign: 1.5,
  stealSign: 2.1,
  sceneOut: 4,
  sceneIn: 4.1,
  thief: 4.3,
  fly: 4.8,
  badge: 5.7,
} as const;

export const REVEAL_SHOW_MS: Record<RevealKind, number> = {
  hit: Math.round((REVEAL_AT_S.verdictSign + NEON_DURATION_S.normal + HOLD_S) * 1000),
  miss: Math.round((REVEAL_AT_S.verdictSign + NEON_DURATION_S.broken + HOLD_S) * 1000),
  stolen: Math.round((Math.max(REVEAL_AT_S.thief + NEON_DURATION_S.tube, REVEAL_AT_S.badge + BADGE_S) + HOLD_S) * 1000),
};

export const REVEAL_STILL_MS = 4000;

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
