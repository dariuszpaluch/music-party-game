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

  it('reads a game saved before the verdicts: a mid-reveal turn and an undo step with the old `correct` answer', () => {
    const card = { trackId: 'x', title: 'Song', artist: 'Band', year: 1990 };
    const oldTurn = {
      playerId: 'p1',
      card,
      step: 'revealed',
      gap: 0,
      pickedGap: null,
      outcome: 'right',
      cover: null,
      problem: null,
      answer: { title: 'Song', artist: 'Band', correct: true, tokenGranted: true },
      steals: [],
      stealEndsAt: null,
      stealMs: 15000,
      stealRemaining: null,
      stolenBy: null,
    };
    const table = {
      editions: [],
      deck: [],
      discard: [],
      order: ['p1'],
      turnIndex: 0,
      round: 1,
      turn: oldTurn,
    };
    const old = {
      ...newGame(),
      phase: 'playing',
      players: [player('p1', 'rudy')],
      table,
      undo: [
        {
          move: 'reveal',
          player: null,
          snapshot: {
            phase: 'playing',
            players: [player('p1', 'rudy')],
            table: { ...table, turn: { ...oldTurn, answer: { ...oldTurn.answer, correct: false } } },
            result: null,
          },
          drawn: [],
        },
      ],
    };

    const game = gameSchema.parse(old);

    expect(game.table?.turn.answer).toEqual({
      title: 'Song',
      artist: 'Band',
      mode: 'type',
      verdict: 'given',
      tokenGranted: true,
    });
    expect(game.table?.turn.thief).toBeNull();
    expect(game.table?.turn.clock).toBeNull();
    expect(game.undo[0].snapshot.table?.turn.answer?.verdict).toBe('none');
  });
});
