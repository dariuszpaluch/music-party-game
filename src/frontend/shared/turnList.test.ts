import { AVATARS } from '../../shared/avatars';
import type { PublicPlayer, TableView } from '../../shared/game';
import { DICTIONARY } from './i18n';
import { nextPlayerOf, placesOf, turnOrderOf } from './turnList';

const player = (id: string, cards: number, tokens = 0): PublicPlayer => ({
  id,
  name: id,
  color: '#fff',
  avatar: AVATARS[0],
  phone: true,
  tokens,
  timeline: Array.from({ length: cards }, () => ({ title: 't', artist: 'a', year: 1990 })),
  stats: { steals: 0, right: 0 },
});

const table = (order: string[], playerId: string, tieBreak: string[] | null = null) =>
  ({ order, turn: { playerId }, tieBreak }) as Pick<TableView, 'order' | 'turn' | 'tieBreak'>;

describe('turn list helpers', () => {
  const all = [player('a', 3), player('b', 5), player('c', 5), player('d', 1)];

  it('lists the players in turn order, players with a Turn skip last', () => {
    expect(turnOrderOf(['c', 'a', 'b'], all).map(({ id }) => id)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('names the next player, and wraps after the last one', () => {
    expect(nextPlayerOf(table(['a', 'b', 'c'], 'a'), all)?.id).toBe('b');
    expect(nextPlayerOf(table(['a', 'b', 'c'], 'c'), all)?.id).toBe('a');
  });

  it('skips players outside the tie-break', () => {
    expect(nextPlayerOf(table(['a', 'b', 'c', 'd'], 'b', ['b', 'd']), all)?.id).toBe('d');
  });

  it('gives shared places by cards, then tokens (1, 1, 3, 4)', () => {
    const places = placesOf(all);
    expect([...places.entries()]).toEqual(
      expect.arrayContaining([
        ['b', 1],
        ['c', 1],
        ['a', 3],
        ['d', 4],
      ]),
    );
    expect(placesOf([player('x', 4, 1), player('y', 4, 2)]).get('x')).toBe(2);
  });
});

describe('steal and goal texts', () => {
  const { positionRange, untilWin } = DICTIONARY.pl;

  it('writes the years around a position with an en dash', () => {
    expect(positionRange({ before: 1983, after: 1992 })).toBe('1983–1992');
    expect(positionRange({ before: 1992, after: null })).toBe('po 1992');
    expect(positionRange({ before: null, after: 1983 })).toBe('przed 1983');
  });

  it('says how many cards win', () => {
    expect(untilWin(10)).toBe('kolejność tur · do wygranej 10');
  });
});
