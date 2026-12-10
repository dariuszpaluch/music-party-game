import { DEFAULT_SETTINGS, PLAYER_COLORS } from '../../shared/game';
import { findPlayerByToken, joinLobby } from './lobby';
import { newGame, type GameState } from './state';

const AT = '2026-12-07T18:00:00.000Z';

/**
 * Joins one player and fails the test when the join is refused.
 * @param state - Game before the join.
 * @param name - Typed name.
 * @param n - Number for the id and token.
 */
const join = (state: GameState, name: string, n = state.players.length + 1): GameState => {
  const result = joinLobby(state, { name, id: `p${n}`, token: `t${n}`, joinedAt: AT });
  if (!result.ok) throw new Error(`join refused: ${result.error}`);
  return result.state;
};

describe('joinLobby', () => {
  it('adds a player with a trimmed name, the first colour and the seat token', () => {
    const result = joinLobby(newGame(), { name: '  Tomek ', id: 'p1', token: 't1', joinedAt: AT });

    expect(result).toEqual({
      ok: true,
      player: {
        id: 'p1',
        name: 'Tomek',
        color: '#5CC8FF',
        avatar: 'kasia',
        token: 't1',
        joinedAt: AT,
        phone: true,
        tokens: 2,
        timeline: [],
        stats: { steals: 0, right: 0 },
      },
      state: {
        phase: 'lobby',
        players: [
          {
            id: 'p1',
            name: 'Tomek',
            color: '#5CC8FF',
            avatar: 'kasia',
            token: 't1',
            joinedAt: AT,
            phone: true,
            tokens: 2,
            timeline: [],
            stats: { steals: 0, right: 0 },
          },
        ],
        removed: [],
        table: null,
        target: 10,
        settings: DEFAULT_SETTINGS,
        result: null,
        undo: [],
      },
    });
  });

  it('gives each player another colour', () => {
    const state = join(join(join(newGame(), 'Kasia'), 'Ola'), 'Tomek');

    expect(state.players.map((p) => p.color)).toEqual(['#5CC8FF', '#FF9F43', '#B8F15A']);
  });

  it('does not change the state it gets', () => {
    const before = newGame();
    join(before, 'Kasia');

    expect(before.players).toEqual([]);
  });

  it.each([
    ['', 'name-empty'],
    ['   ', 'name-empty'],
    ['Abcdefghijk', 'name-too-long'],
    ['tomek', 'name-capital'],
    ['  tomek', 'name-capital'],
  ])('refuses the name %j with %s', (name, error) => {
    expect(joinLobby(newGame(), { name, id: 'p1', token: 't1', joinedAt: AT })).toEqual({ ok: false, error });
  });

  it('accepts 10 characters, also Polish letters, and a capital Polish letter', () => {
    expect(join(newGame(), 'Żółćżółćżó').players[0].name).toBe('Żółćżółćżó');
    expect(join(newGame(), 'Łukasz').players[0].name).toBe('Łukasz');
  });

  it('gives the first free avatar when none is picked', () => {
    const state = join(join(newGame(), 'Kasia'), 'Ola');

    expect(state.players.map((p) => p.avatar)).toEqual(['kasia', 'ola']);
  });

  it('seats a player with the avatar they picked', () => {
    const result = joinLobby(newGame(), {
      name: 'Tomek',
      id: 'p1',
      token: 't1',
      joinedAt: AT,
      avatar: 'rudy',
    });

    expect(result.ok && result.player.avatar).toBe('rudy');
  });

  it('refuses a taken avatar and gives the free ones to the others', () => {
    const state = joinLobby(newGame(), {
      name: 'Tomek',
      id: 'p1',
      token: 't1',
      joinedAt: AT,
      avatar: 'rudy',
    });
    if (!state.ok) throw new Error('join refused');

    expect(
      joinLobby(state.state, {
        name: 'Ola',
        id: 'p2',
        token: 't2',
        joinedAt: AT,
        avatar: 'rudy',
      }),
    ).toEqual({
      ok: false,
      error: 'avatar-taken',
    });
    expect(join(state.state, 'Ola').players[1].avatar).toBe('kasia');
  });

  it('refuses an avatar that does not exist', () => {
    const input = {
      name: 'Tomek',
      id: 'p1',
      token: 't1',
      joinedAt: AT,
      avatar: 'nope',
    };

    expect(joinLobby(newGame(), input)).toEqual({
      ok: false,
      error: 'avatar-unknown',
    });
  });

  it('gives a host-added player without a phone a free avatar', () => {
    const state = joinLobby(join(newGame(), 'Kasia'), {
      name: 'Babcia',
      id: 'p2',
      token: 'x',
      joinedAt: AT,
      phone: false,
    });

    expect(state.ok && state.player.avatar).toBe('ola');
  });

  it.each([
    ['Tomek', 'TOMEK'],
    ['Łukasz', 'LUKASZ'],
    ['Zośka', 'ZOSKA'],
    ['Ania', ' ANIA '],
  ])('refuses %j after %j as taken', (first, second) => {
    const state = join(newGame(), first);

    expect(joinLobby(state, { name: second, id: 'p2', token: 't2', joinedAt: AT })).toEqual({
      ok: false,
      error: 'name-taken',
    });
  });

  it('is full when every colour is taken', () => {
    let state = newGame();
    for (let n = 1; n <= PLAYER_COLORS.length; n++) state = join(state, `Gracz ${n}`, n);

    expect(new Set(state.players.map((p) => p.color)).size).toBe(PLAYER_COLORS.length);
    expect(joinLobby(state, { name: 'Late', id: 'x', token: 'x', joinedAt: AT })).toEqual({
      ok: false,
      error: 'lobby-full',
    });
  });
});

describe('findPlayerByToken', () => {
  it('finds the seat of a token, and nothing for an unknown one', () => {
    const state = join(join(newGame(), 'Kasia'), 'Ola');

    expect(findPlayerByToken(state, 't2')?.name).toBe('Ola');
    expect(findPlayerByToken(state, 'nope')).toBeUndefined();
  });
});
