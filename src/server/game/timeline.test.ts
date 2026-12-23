import { insertSorted, placementIsRight } from './timeline';

const timeline = (...years: number[]) => years.map((year) => ({ year }));

describe('placementIsRight', () => {
  it('takes any year on an empty timeline', () => {
    expect(placementIsRight([], 0, 1999)).toBe(true);
  });

  it('checks the first position (before the oldest card)', () => {
    expect(placementIsRight(timeline(1980, 1990), 0, 1975)).toBe(true);
    expect(placementIsRight(timeline(1980, 1990), 0, 1985)).toBe(false);
  });

  it('checks the last position (after the newest card)', () => {
    expect(placementIsRight(timeline(1980, 1990), 2, 2001)).toBe(true);
    expect(placementIsRight(timeline(1980, 1990), 2, 1985)).toBe(false);
  });

  it('checks a middle position', () => {
    expect(placementIsRight(timeline(1980, 1990), 1, 1985)).toBe(true);
    expect(placementIsRight(timeline(1980, 1990), 1, 1995)).toBe(false);
    expect(placementIsRight(timeline(1980, 1990), 1, 1970)).toBe(false);
  });

  it('takes a card with the same year just before or just after that card', () => {
    expect(placementIsRight(timeline(1980, 1990, 2000), 1, 1990)).toBe(true);
    expect(placementIsRight(timeline(1980, 1990, 2000), 2, 1990)).toBe(true);
    expect(placementIsRight(timeline(1990), 0, 1990)).toBe(true);
    expect(placementIsRight(timeline(1990), 1, 1990)).toBe(true);
  });

  it('refuses the same year two positions away', () => {
    expect(placementIsRight(timeline(1980, 1990, 2000), 0, 1990)).toBe(false);
    expect(placementIsRight(timeline(1980, 1990, 2000), 3, 1990)).toBe(false);
  });
});

describe('insertSorted', () => {
  it('puts the card in year order, after cards of the same year', () => {
    const cards = [
      { year: 1980, id: 'a' },
      { year: 1990, id: 'b' },
    ];

    expect(insertSorted(cards, { year: 1990, id: 'c' }).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    expect(insertSorted(cards, { year: 1970, id: 'd' }).map(({ id }) => id)).toEqual(['d', 'a', 'b']);
    expect(insertSorted(cards, { year: 1985, id: 'e' }).map(({ id }) => id)).toEqual(['a', 'e', 'b']);
    expect(cards).toHaveLength(2);
  });
});
