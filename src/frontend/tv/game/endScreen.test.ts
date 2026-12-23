import { barHeightOf, nameSignSize } from './endScreen';

describe('nameSignSize', () => {
  it('keeps the full size for a short name', () => {
    expect(nameSignSize('OLA')).toBe(58);
  });

  it('shrinks a long name so the sign fits its card, and never below the smallest size', () => {
    expect(nameSignSize('MAŁGORZATA-ŹDŹBŁO')).toBeLessThan(58);
    expect(nameSignSize('MAŁGORZATA-ŹDŹBŁO') * 17).toBeLessThanOrEqual(500);
    expect(nameSignSize('X'.repeat(80))).toBe(24);
  });
});

describe('barHeightOf', () => {
  it('makes newer songs taller, between 28 and 100 percent', () => {
    expect(barHeightOf(1960)).toBe(28);
    expect(barHeightOf(2020)).toBe(100);
    expect(barHeightOf(1990)).toBeGreaterThan(barHeightOf(1970));
    expect(barHeightOf(1900)).toBe(28);
    expect(barHeightOf(2050)).toBe(100);
  });
});
