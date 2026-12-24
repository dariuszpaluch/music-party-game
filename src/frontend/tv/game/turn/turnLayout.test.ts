import { cardSizeOf } from './turnLayout';

describe('cardSizeOf with the Positions the host clicks', () => {
  it('keeps two rows of big cards on a tall screen, then two rows of middle cards', () => {
    expect(cardSizeOf(11, 'tall')).toBe('md');
    expect(cardSizeOf(12, 'tall')).toBe('sm');
    expect(cardSizeOf(18, 'tall')).toBe('sm');
    expect(cardSizeOf(19, 'tall')).toBe('xs');
  });

  it('fits one row of middle cards next to the host panel, then two rows of the smallest', () => {
    expect(cardSizeOf(3, 'mid')).toBe('md');
    expect(cardSizeOf(4, 'mid')).toBe('sm');
    expect(cardSizeOf(6, 'mid')).toBe('sm');
    expect(cardSizeOf(7, 'mid')).toBe('xxs');
    expect(cardSizeOf(5, 'low')).toBe('sm');
    expect(cardSizeOf(6, 'low')).toBe('xxs');
  });
});
