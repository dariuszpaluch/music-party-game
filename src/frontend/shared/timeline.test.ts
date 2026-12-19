import { positionBounds, yearColor } from './timeline';

describe('timeline helpers', () => {
  it('gives neighbouring years different colours and the same year the same colour', () => {
    const colors = [2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029].map(yearColor);
    expect(new Set(colors).size).toBe(10);
    expect(yearColor(2009)).not.toBe(yearColor(2010));
    expect(yearColor(2023)).toBe(yearColor(1993));
  });

  it('names the years around a position', () => {
    const timeline = [1977, 1992].map((year) => ({ title: 't', artist: 'a', year }));
    expect(positionBounds(timeline, 0)).toEqual({ before: null, after: 1977 });
    expect(positionBounds(timeline, 1)).toEqual({ before: 1977, after: 1992 });
    expect(positionBounds(timeline, 2)).toEqual({ before: 1992, after: null });
  });
});
