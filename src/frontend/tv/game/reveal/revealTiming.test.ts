import { NEON_DURATION_S } from '../../../ui/NeonSign';
import { MAX_SHOW_S, REVEAL_AT_S, REVEAL_SHOW_MS } from './revealTiming';

describe('REVEAL_SHOW_MS', () => {
  it('keeps every show within about 7 s', () => {
    Object.values(REVEAL_SHOW_MS).forEach((ms) => expect(ms).toBeLessThanOrEqual(MAX_SHOW_S * 1000));
  });

  it('closes each show after its last sign is lit', () => {
    const lit = (at: number, mode: keyof typeof NEON_DURATION_S): number => (at + NEON_DURATION_S[mode]) * 1000;
    expect(REVEAL_SHOW_MS.hit).toBeGreaterThan(lit(REVEAL_AT_S.verdictSign, 'normal'));
    expect(REVEAL_SHOW_MS.miss).toBeGreaterThan(lit(REVEAL_AT_S.verdictSign, 'broken'));
    expect(REVEAL_SHOW_MS.stolen).toBeGreaterThan(lit(REVEAL_AT_S.thief, 'tube'));
  });

  it('lets the steal sign finish before the thief scene takes over', () => {
    expect(REVEAL_AT_S.stealSign + NEON_DURATION_S.normal).toBeLessThanOrEqual(REVEAL_AT_S.sceneOut);
    expect(REVEAL_AT_S.sceneOut).toBeLessThan(REVEAL_AT_S.thief);
  });
});
