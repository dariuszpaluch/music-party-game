import type { PublicPlayer } from '../../../shared/game';
import { barHeightOf, nameSignSize, rowsOf } from './endScreen';

const player = (id: string): PublicPlayer => ({
  id,
  name: id,
  color: '#fff',
  avatar: 'avatar-1',
  phone: true,
  tokens: 0,
  timeline: [],
  stats: { steals: 0, right: 0 },
});

describe('rowsOf', () => {
  it('keeps the order and the real places of the ranking, so a shared 1st place stays 1, 1, 3', () => {
    const rows = rowsOf(
      [player('a'), player('b'), player('c')],
      [
        { playerId: 'b', place: 1 },
        { playerId: 'a', place: 1 },
        { playerId: 'c', place: 3 },
      ],
    );
    expect(rows.map(({ player: { id }, place }) => `${id}${place}`)).toEqual(['b1', 'a1', 'c3']);
  });

  it('skips a ranked player who is not at the table any more', () => {
    expect(
      rowsOf(
        [player('a')],
        [
          { playerId: 'x', place: 1 },
          { playerId: 'a', place: 2 },
        ],
      ),
    ).toHaveLength(1);
  });
});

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
