import { revealKind, rightPositionBounds } from './reveal';

describe('reveal helpers', () => {
  it('chooses the show by outcome and steal winner', () => {
    expect(revealKind({ outcome: 'right', stolenBy: null })).toBe('hit');
    expect(revealKind({ outcome: 'wrong', stolenBy: null })).toBe('miss');
    expect(revealKind({ outcome: 'wrong', stolenBy: 'p2' })).toBe('stolen');
  });

  it('plays no show when the Selection clock ran out or the turn was ended', () => {
    expect(revealKind({ outcome: 'timeout', stolenBy: null })).toBeNull();
    expect(revealKind({ outcome: 'ended', stolenBy: null })).toBeNull();
  });

  it('finds the cards around the right place of a year', () => {
    const timeline = [{ year: 1977 }, { year: 1983 }, { year: 1992 }];
    expect(rightPositionBounds(timeline, 1988)).toEqual({ before: 1983, after: 1992 });
    expect(rightPositionBounds(timeline, 1950)).toEqual({ before: null, after: 1977 });
    expect(rightPositionBounds(timeline, 2001)).toEqual({ before: 1992, after: null });
    expect(rightPositionBounds(timeline, 1983)).toEqual({ before: 1983, after: 1992 });
    expect(rightPositionBounds([], 1983)).toEqual({ before: null, after: null });
  });
});
