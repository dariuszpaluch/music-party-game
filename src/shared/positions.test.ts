import { positionsOf } from './positions';

const positionsIn = (...years: number[]): number[] => positionsOf(years.map((year) => ({ year })));

describe('positionsOf', () => {
  it('leaves out the place between two Cards of the same year and keeps the other numbers', () => {
    expect(positionsIn(1987, 1988, 1988, 2008)).toEqual([0, 1, 3, 4]);
  });

  it('has none inside a longer group, also at the start and the end of the Timeline', () => {
    expect(positionsIn(1988, 1988, 1988)).toEqual([0, 3]);
    expect(positionsIn(1970, 1988, 1988, 1988)).toEqual([0, 1, 4]);
  });

  it('keeps the Position between neighbour years', () => {
    expect(positionsIn(1987, 1988, 1989)).toEqual([0, 1, 2, 3]);
  });

  it('has one Position on an empty Timeline', () => {
    expect(positionsIn()).toEqual([0]);
  });
});
