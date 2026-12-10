import { confettiFor, heroKind, podiumSlots, tierOf } from './podium';

describe('end screen helpers', () => {
  it('puts 1st in the middle: 2nd, 1st, 3rd from left to right', () => {
    expect(podiumSlots(['a', 'b', 'c', 'd'])).toEqual(['b', 'a', 'c']);
  });

  it('shows fewer blocks for fewer players', () => {
    expect(podiumSlots(['a', 'b'])).toEqual(['b', 'a']);
    expect(podiumSlots(['a'])).toEqual(['a']);
    expect(podiumSlots([])).toEqual([]);
  });

  it('keeps the real places of a shared podium (1, 1, 3)', () => {
    const rows = [{ place: 1 }, { place: 1 }, { place: 3 }];
    expect(podiumSlots(rows).map(({ place }) => place)).toEqual([1, 1, 3]);
  });

  it('picks the hero card by place', () => {
    expect([1, 2, 3, 4, 9].map(heroKind)).toEqual(['winner', 'podium', 'podium', 'other', 'other']);
  });

  it('gives the most confetti to 1st, some to 2nd and 3rd and none below', () => {
    const counts = [1, 2, 3, 4].map((place) => confettiFor(place)?.count ?? 0);
    expect(counts[0]).toBeGreaterThan(counts[1]);
    expect(counts[1]).toBeGreaterThan(counts[2]);
    expect(counts[2]).toBeGreaterThan(0);
    expect(counts[3]).toBe(0);
  });

  it('gives places below 3rd the look of 3rd', () => {
    expect([1, 2, 3, 6].map(tierOf)).toEqual([1, 2, 3, 3]);
  });
});
