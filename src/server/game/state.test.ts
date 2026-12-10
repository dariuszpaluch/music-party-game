import { gameSchema, newGame } from './state';

const player = (id: string, avatar?: string) => ({
  id,
  name: id,
  color: '#fff',
  token: `t-${id}`,
  joinedAt: '2026-12-07T18:00:00.000Z',
  ...(avatar ? { avatar } : {}),
});

describe('gameSchema', () => {
  it('gives players of a game saved before the avatars a free avatar each, and keeps the avatars that exist', () => {
    const old = {
      ...newGame(),
      players: [player('p1'), player('p2', 'kasia'), player('p3')],
    };

    expect(gameSchema.parse(old).players.map((p) => p.avatar)).toEqual(['ola', 'kasia', 'tomek']);
  });

  it('reads a game with avatars as it is', () => {
    const saved = { ...newGame(), players: [player('p1', 'rudy')] };

    expect(gameSchema.parse(saved).players[0].avatar).toBe('rudy');
  });
});
