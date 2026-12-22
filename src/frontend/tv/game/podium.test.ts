import { AVATARS } from '../../../shared/avatars';
import { START_TOKENS, type PublicPlayer } from '../../../shared/game';
import { podiumOf } from './podium';

const player = (id: string, cards = 1, tokens = START_TOKENS): PublicPlayer => ({
  id,
  name: id,
  color: '#fff',
  avatar: AVATARS[0],
  phone: true,
  tokens,
  timeline: Array.from({ length: cards }, () => ({ title: 't', artist: 'a', year: 1990 })),
  stats: { steals: 0, right: 0 },
});

const shown = (players: PublicPlayer[]) => {
  const podium = podiumOf(players);

  return (
    podium && {
      steps: podium.steps.map(({ player: { id }, place }) => [id, place]),
      leaders: podium.leaders.map(({ id }) => id),
    }
  );
};

describe('podiumOf', () => {
  it('gives no podium before the first point of the game', () => {
    expect(shown([player('a'), player('b'), player('c')])).toBeNull();
  });

  it('gives no podium when a player only spent a token', () => {
    expect(shown([player('a', 1, START_TOKENS - 1), player('b')])).toBeNull();
  });

  it('gives the podium after the first card', () => {
    expect(shown([player('a'), player('b', 2), player('c')])).toEqual({
      steps: [
        ['b', 1],
        ['a', 2],
        ['c', 2],
      ],
      leaders: ['b'],
    });
  });

  it('gives the podium after the first token', () => {
    expect(shown([player('a'), player('b', 1, START_TOKENS + 1)])).toEqual({
      steps: [
        ['b', 1],
        ['a', 2],
      ],
      leaders: ['b'],
    });
  });

  it('ranks by Cards, then Tokens, and equal players share a place (1, 1, 3)', () => {
    expect(shown([player('a', 3, 1), player('b', 5, 0), player('c', 5, 0), player('d', 3, 4), player('e', 2)])).toEqual(
      {
        steps: [
          ['b', 1],
          ['c', 1],
          ['d', 3],
        ],
        leaders: ['b', 'c'],
      },
    );
  });

  it('lists every tied leader, also when the podium has no step left for one', () => {
    expect(shown([player('a', 2), player('b', 2), player('c', 2), player('d', 2)])).toEqual({
      steps: [
        ['a', 1],
        ['b', 1],
        ['c', 1],
      ],
      leaders: ['a', 'b', 'c', 'd'],
    });
  });
});
