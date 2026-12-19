import { cardSizeOf } from './turnLayout';

describe('cardSizeOf', () => {
  it('keeps the big cards on a tall screen up to two full rows', () => {
    expect(cardSizeOf(16, 'tall')).toBe('md');
    expect(cardSizeOf(17, 'tall')).toBe('sm');
  });

  it('uses the middle cards on a laptop screen from the second row', () => {
    expect(cardSizeOf(5, 'mid')).toBe('md');
    expect(cardSizeOf(6, 'mid')).toBe('sm');
    expect(cardSizeOf(16, 'mid')).toBe('sm');
    expect(cardSizeOf(17, 'mid')).toBe('xs');
  });

  it('uses the smallest cards as soon as one row of the middle ones is full on a low screen', () => {
    expect(cardSizeOf(7, 'low')).toBe('sm');
    expect(cardSizeOf(8, 'low')).toBe('xs');
  });
});

describe('cardSizeOf with the Positions the host clicks', () => {
  it('gives the cards less room when a Position sits between them', () => {
    expect(cardSizeOf(12, 'tall', true)).toBe('md');
    expect(cardSizeOf(13, 'tall', true)).toBe('sm');
    expect(cardSizeOf(4, 'mid', true)).toBe('sm');
    expect(cardSizeOf(14, 'mid', true)).toBe('sm');
    expect(cardSizeOf(15, 'mid', true)).toBe('xxs');
    expect(cardSizeOf(7, 'low', true)).toBe('xxs');
  });
});
