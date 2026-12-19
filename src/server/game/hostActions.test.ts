import { HttpError } from '../core';
import { nextDeadline, settleClock } from './clock';
import { omitSong, removePlayer, requirePhoneless, setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { newGame, type Card, type GameState } from './state';
import { judgeAnswer, giveAnswer, next, reveal, start, withTurn } from './turn';

const AT = '2026-12-07T18:00:00.000Z';
const FIRST = () => 0;

const card = (n: number, year: number): Card => ({
  spotifyId: `song-${n}`,
  title: `Song ${n}`,
  artist: `Artist ${n}`,
  year,
});
const DECK = [
  card(1, 1977),
  card(2, 1983),
  card(3, 1992),
  card(4, 2018),
  card(5, 1990),
  card(6, 1975),
  card(7, 2001),
  card(8, 1969),
];

const lobby = (...names: string[]): GameState =>
  names.reduce((state, name, i) => {
    const result = joinLobby(state, { name, id: `p${i + 1}`, playerKey: `t${i + 1}`, joinedAt: AT });

    if (!result.ok) {
      throw new Error(result.error);
    }

    return result.state;
  }, newGame());

const playing = (...names: string[]): GameState => {
  const started = start(lobby(...names), { cards: DECK, collections: [], random: FIRST });

  return started;
};

const joinRunningGame = (state: GameState, name: string, id: string): GameState => {
  const result = joinLobby(state, { name, id, playerKey: `t-${id}`, joinedAt: AT });

  if (!result.ok) {
    throw new Error(result.error);
  }

  return result.state;
};

const refusal = (rule: () => unknown): string => {
  try {
    rule();
  } catch (error) {
    if (error instanceof HttpError) {
      return error.message;
    }

    throw error;
  }

  return 'no refusal';
};

describe('pause', () => {
  it('sets and clears the pause, and does nothing when it is already so', () => {
    const state = playing('Kasia', 'Ola');
    const paused = setPaused(state, true);

    expect(paused.table?.paused).toBe(true);
    expect(setPaused(paused, true)).toBe(paused);
    expect(setPaused(paused, false).table?.paused).toBe(false);
  });

  it('refuses an Answer of the active phone and "Next" while paused', () => {
    const paused = setPaused(playing('Kasia', 'Ola'), true);

    expect(refusal(() => giveAnswer(paused, 'p2', 0))).toBe('paused');
    expect(refusal(() => next(paused))).toBe('paused');
    expect(paused.table?.turn.position).toBeNull();
  });

  it('lets the game go on after the resume', () => {
    const resumed = setPaused(setPaused(playing('Kasia', 'Ola'), true), false);

    expect(giveAnswer(resumed, 'p2', 0).table?.turn.position).toBe(0);
  });

  it('is refused in the lobby', () => {
    expect(refusal(() => setPaused(lobby('Kasia'), true))).toBe('not-playing');
  });
});

describe('omitSong', () => {
  it('gives the same player the next card, free, and keeps the song out of their timeline', () => {
    const state = playing('Kasia', 'Ola');
    const after = omitSong(state);

    expect(after.table?.turn).toMatchObject({ playerId: 'p2', step: 'placing', position: null, card: DECK[3] });
    expect(after.table?.droppedCards).toEqual([DECK[2]]);
    expect(after.players.map(({ tokens }) => tokens)).toEqual([2, 2]);
  });

  it('is refused after the Answer, while paused, with an empty deck and in the lobby', () => {
    const started = playing('Kasia', 'Ola');

    expect(refusal(() => omitSong(reveal(giveAnswer(started, 'p2', 0))))).toBe('not-placing');
    expect(refusal(() => omitSong(setPaused(started, true)))).toBe('paused');
    expect(refusal(() => omitSong({ ...started, table: { ...started.table!, deck: [] } }))).toBe('deck-empty');
    expect(refusal(() => omitSong(lobby('Kasia')))).toBe('not-playing');
  });
});

describe('requirePhoneless', () => {
  it('passes a Phoneless player and refuses one with a phone or an unknown id', () => {
    const state = playing('Kasia', 'Ola');
    const phoneless = { ...state, players: state.players.map((p) => (p.id === 'p2' ? { ...p, phone: false } : p)) };

    expect(() => requirePhoneless(phoneless, 'p2')).not.toThrow();
    expect(refusal(() => requirePhoneless(phoneless, 'p1'))).toBe('has-phone');
    expect(refusal(() => requirePhoneless(phoneless, 'nobody'))).toBe('no-player');
  });
});

describe('removePlayer', () => {
  it('takes a player out of the lobby and remembers the Player key', () => {
    const state = removePlayer(lobby('Kasia', 'Ola'), 'p1');

    expect(state.players.map(({ id }) => id)).toEqual(['p2']);
    expect(state.removed).toEqual([{ id: 'p1', playerKey: 't1' }]);
  });

  it('frees the name of a removed player', () => {
    const state = removePlayer(lobby('Kasia'), 'p1');

    expect(joinLobby(state, { name: 'Kasia', id: 'x', playerKey: 'x', joinedAt: AT }).ok).toBe(true);
  });

  it('refuses an unknown player', () => {
    expect(refusal(() => removePlayer(lobby('Kasia'), 'nope'))).toBe('no-player');
  });

  it('removes a player who is not active: leaves the order, the cards are dropped, the turn stays', () => {
    const state = playing('Kasia', 'Ola', 'Tomek');
    const after = removePlayer(state, 'p1');

    expect(after.table?.order).toEqual(['p2', 'p3']);
    expect(after.table?.turn).toBe(state.table?.turn);
    expect(after.table?.turnIndex).toBe(0);
    expect(after.players.map(({ id }) => id)).toEqual(['p2', 'p3']);
    expect(after.table?.droppedCards).toEqual([DECK[2]]);
  });

  it('moves the pointer back when a player before it is removed', () => {
    const second = next(reveal(giveAnswer(playing('Kasia', 'Ola', 'Tomek'), 'p2', 0)));
    const after = removePlayer(second, 'p2');

    expect(after.table).toMatchObject({ order: ['p3', 'p1'], turnIndex: 0 });
    expect(after.table?.turn.playerId).toBe('p3');
  });

  it('starts the next turn at once, with a new card, when the active player is removed', () => {
    const state = playing('Kasia', 'Ola', 'Tomek');
    const after = removePlayer(state, 'p2');

    expect(after.table?.order).toEqual(['p3', 'p1']);
    expect(after.table?.turn).toMatchObject({ playerId: 'p3', step: 'placing', position: null });
    expect(after.table?.turn.card).toEqual(DECK[4]);
    expect(after.table?.droppedCards).toEqual([DECK[0], DECK[3]]);
    expect(after.table?.round).toBe(1);
  });

  it('starts a new round with the players with a Turn skip when the last player of the order is removed', () => {
    const withTurnSkip = joinRunningGame(next(reveal(giveAnswer(playing('Kasia', 'Ola'), 'p2', 0))), 'Tomek', 'p3');
    const after = removePlayer(withTurnSkip, 'p1');

    expect(after.table).toMatchObject({ order: ['p2', 'p3'], turnSkip: [], round: 2, turnIndex: 0 });
    expect(after.table?.turn.playerId).toBe('p2');
  });

  it('ends a pause when the active player is removed: a new song starts', () => {
    const after = removePlayer(setPaused(playing('Kasia', 'Ola'), true), 'p2');

    expect(after.table?.paused).toBe(false);
  });

  it('does not drop a card twice when the active player is removed after a right reveal', () => {
    const revealed = reveal(giveAnswer(playing('Kasia', 'Ola', 'Tomek'), 'p2', 1));
    const after = removePlayer(revealed, 'p2');

    expect(after.table?.droppedCards).toEqual([DECK[0], DECK[3]]);
  });

  it('closes the ask step when the active player is removed and nobody can play', () => {
    const asking = withTurn(playing('Kasia'), { ask: 'open' });
    const after = removePlayer(asking, 'p1');

    expect(after.table?.turn).toMatchObject({ step: 'revealed', outcome: 'ended', ask: null, clock: null });
  });

  it('keeps the game with no active turn when the last player is removed', () => {
    const state = playing('Kasia');
    const after = removePlayer(state, 'p1');

    expect(after.players).toEqual([]);
    expect(after.table).toMatchObject({ order: [] });
    expect(after.table?.turn).toMatchObject({ step: 'revealed', outcome: 'ended' });
    expect(refusal(() => next(after))).toBe('no-players');
  });

  it('leaves no clock when the last player is removed, also from a paused game', () => {
    const NOW = 1_000;
    const running = settleClock(judgeAnswer(reveal(giveAnswer(playing('Kasia'), 'p1', 0)), false), NOW);
    expect(running.table?.turn.clock?.name).toBe('autoAdvance');
    const paused = setPaused(running, true, NOW);

    for (const state of [running, paused]) {
      const after = settleClock(removePlayer(state, 'p1'), NOW);

      expect(after.table).toMatchObject({ paused: false });
      expect(after.table?.turn.clock).toBeNull();
      expect(nextDeadline(after)).toBeNull();
    }
  });

  it('lets "Next" go on with a player with a Turn skip after the last player was removed', () => {
    const empty = removePlayer(playing('Kasia'), 'p1');
    const after = next(joinRunningGame(empty, 'Ola', 'p2'));

    expect(after.table).toMatchObject({ order: ['p2'], turnSkip: [], round: 2 });
    expect(after.table?.turn).toMatchObject({ playerId: 'p2', step: 'placing' });
  });

  it('removes a player with a Turn skip', () => {
    const withTurnSkip = joinRunningGame(playing('Kasia', 'Ola'), 'Tomek', 'p3');
    const after = removePlayer(withTurnSkip, 'p3');

    expect(after.table?.turnSkip).toEqual([]);
    expect(after.table?.order).toEqual(['p2', 'p1']);
    expect(after.table?.droppedCards).toHaveLength(1);
  });

  it('ends the game when the next turn has no card to draw', () => {
    const state = start(lobby('Kasia', 'Ola'), { cards: DECK.slice(0, 3), collections: [], random: FIRST });
    const after = removePlayer(state, 'p2');

    expect(after.phase).toBe('ended');
    expect(after.result).toEqual([{ playerId: 'p1', place: 1 }]);
  });

  it('ends the game when the active player leaves at the end of a round and someone is at the target', () => {
    const state = start({ ...lobby('Kasia', 'Ola'), target: 2 }, { cards: DECK, collections: [], random: FIRST });
    const second = next(reveal(giveAnswer(state, 'p2', 1)));
    const lastTurn = giveAnswer(second, 'p1', 1);

    expect(removePlayer(lastTurn, 'p1').phase).toBe('ended');
  });

  it('refuses to remove a player after the game has ended', () => {
    const state = start(lobby('Kasia', 'Ola'), { cards: DECK.slice(0, 3), collections: [], random: FIRST });
    const ended = removePlayer(state, 'p2');

    expect(refusal(() => removePlayer(ended, 'p1'))).toBe('not-playing');
  });
});

describe('Turn skip', () => {
  it('gets a starting card and 2 tokens at once, but is not in the order until the next round', () => {
    const state = playing('Kasia', 'Ola');
    const withTurnSkip = joinRunningGame(state, 'Tomek', 'p3');

    expect(withTurnSkip.players[2]).toMatchObject({ id: 'p3', tokens: 2, timeline: [DECK[3]] });
    expect(withTurnSkip.table).toMatchObject({ order: ['p2', 'p1'], turnSkip: ['p3'] });
    expect(withTurnSkip.table?.deck).toEqual(DECK.slice(4));
  });

  it('joins the end of the order when "Next" wraps past the last player', () => {
    const withTurnSkip = joinRunningGame(playing('Kasia', 'Ola'), 'Tomek', 'p3');
    const second = next(reveal(giveAnswer(withTurnSkip, 'p2', 0)));

    expect(second.table).toMatchObject({ order: ['p2', 'p1'], turnSkip: ['p3'], round: 1 });
    const third = next(reveal(giveAnswer(second, 'p1', 0)));

    expect(third.table).toMatchObject({ order: ['p2', 'p1', 'p3'], turnSkip: [], round: 2, turnIndex: 0 });
    expect(third.table?.turn.playerId).toBe('p2');
  });

  it('plays after the others in the next round', () => {
    const withTurnSkip = joinRunningGame(playing('Kasia', 'Ola'), 'Tomek', 'p3');
    const round2 = [0, 1].reduce((state, i) => next(reveal(giveAnswer(state, state.table!.order[i], 0))), withTurnSkip);
    const third = next(reveal(giveAnswer(round2, 'p2', 0)));
    const fourth = next(reveal(giveAnswer(third, 'p1', 0)));

    expect(fourth.table?.turn.playerId).toBe('p3');
  });

  it('refuses the name of a player in the game and an eleventh player', () => {
    const state = start(lobby('Kasia', 'Ola'), {
      cards: Array.from({ length: 20 }, (_, i) => card(i + 1, 1950 + i)),
      collections: [],
      random: FIRST,
    });

    expect(joinLobby(state, { name: 'OLA', id: 'x', playerKey: 'x', joinedAt: AT })).toEqual({
      ok: false,
      error: 'name-taken',
    });
    const full = Array.from({ length: 8 }).reduce<GameState>(
      (s, _, i) => joinRunningGame(s, `Gracz ${i}`, `l${i}`),
      state,
    );
    expect(joinLobby(full, { name: 'Last', id: 'x', playerKey: 'x', joinedAt: AT })).toEqual({
      ok: false,
      error: 'lobby-full',
    });
  });

  it('is refused when the deck has no card left for the starting card', () => {
    const state = start(lobby('Kasia', 'Ola'), { cards: DECK.slice(0, 4), collections: [], random: FIRST });
    const afterNext = next(reveal(giveAnswer(state, 'p2', 0)));

    expect(joinLobby(afterNext, { name: 'Tomek', id: 'x', playerKey: 'x', joinedAt: AT })).toEqual({
      ok: false,
      error: 'no-cards',
    });
  });

  it('adds a Phoneless player: same rules, flagged', () => {
    const result = joinLobby(playing('Kasia', 'Ola'), {
      name: 'Babcia',
      id: 'p3',
      playerKey: 'x',
      joinedAt: AT,
      phone: false,
    });

    expect(result.ok && result.player).toMatchObject({ name: 'Babcia', phone: false, tokens: 2 });
  });
});
