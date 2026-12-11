import { medalOf } from './medal';

describe('medalOf', () => {
  it.each([
    [1, 'gold'],
    [2, 'silver'],
    [3, 'bronze'],
    [4, null],
    [10, null],
  ])('gives place %i the medal %j', (place, medal) => {
    expect(medalOf(place)).toBe(medal);
  });

  it('follows the real place, so a shared 1st place gives two golds and then bronze', () => {
    expect([1, 1, 3].map(medalOf)).toEqual(['gold', 'gold', 'bronze']);
  });
});
