import type { PublicPlayer } from '../../shared/game';
import { rowsOf } from './standingRows';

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
    const rows = rowsOf(
      [player('a')],
      [
        { playerId: 'x', place: 1 },
        { playerId: 'a', place: 2 },
      ],
    );
    expect(rows.map(({ player: { id }, place }) => `${id}${place}`)).toEqual(['a2']);
  });
});
