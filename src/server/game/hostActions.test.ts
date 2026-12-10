import { HttpError } from '@home/core';

import { disableSong, endTurn, playFor, removePlayer, setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { newGame, type Card, type GameState } from './state';
import { lockIn, next, reveal, start } from './turn';

const AT = '2026-12-07T18:00:00.000Z';
/** Always the first choice: `shuffle` then turns [a, b, c] into [b, c, a]. */
const FIRST = () => 0;

/**
 * A song card.
 * @param n - Number for the id and title.
 * @param year - Year.
 */
const card = (n: number, year: number): Card => ({
  trackId: `track-${n}`,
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

/**
 * A lobby with players p1, p2, ... in join order.
 * @param names - Player names.
 */
const lobby = (...names: string[]): GameState =>
  names.reduce((state, name, i) => {
    const result = joinLobby(state, { name, id: `p${i + 1}`, token: `t${i + 1}`, joinedAt: AT });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  }, newGame());

/**
 * A running game. With `FIRST` the order is p2, p3, ..., p1; p2 plays first with card 4 (2018).
 * @param names - Player names (two or three).
 */
const playing = (...names: string[]): GameState => {
  const started = start(lobby(...names), { cards: DECK, editions: [], random: FIRST });
  return started;
};

/**
 * A late join of a player.
 * @param state - Running game.
 * @param name - Name.
 * @param id - Player id.
 */
const joinLate = (state: GameState, name: string, id: string): GameState => {
  const result = joinLobby(state, { name, id, token: `t-${id}`, joinedAt: AT });
  if (!result.ok) throw new Error(result.error);
  return result.state;
};

/**
 * Runs a rule and returns the code it refused with.
 * @param rule - The call.
 */
const refusal = (rule: () => unknown): string => {
  try {
    rule();
  } catch (error) {
    if (error instanceof HttpError) return error.message;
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

  it('refuses a lock-in of the active phone and "Next" while paused', () => {
    const paused = setPaused(playing('Kasia', 'Ola'), true);

    expect(refusal(() => lockIn(paused, 'p2', 0))).toBe('paused');
    expect(refusal(() => next(paused))).toBe('paused');
    expect(paused.table?.turn.gap).toBeNull();
  });

  it('lets the game go on after the resume', () => {
    const resumed = setPaused(setPaused(playing('Kasia', 'Ola'), true), false);

    expect(lockIn(resumed, 'p2', 0).table?.turn.gap).toBe(0);
  });

  it('is refused in the lobby', () => {
    expect(refusal(() => setPaused(lobby('Kasia'), true))).toBe('not-playing');
  });
});

describe('endTurn', () => {
  it('discards the card, reveals the turn as ended and gives nobody a token', () => {
    const state = playing('Kasia', 'Ola');
    const ended = endTurn(state);

    expect(ended.table?.turn).toMatchObject({ step: 'revealed', outcome: 'ended', gap: null, answer: null });
    expect(ended.table?.discard).toEqual([DECK[2]]);
    expect(ended.players.map(({ tokens, timeline }) => [tokens, timeline.length])).toEqual([
      [2, 1],
      [2, 1],
    ]);
  });

  it('lets "Next" go on to the other player', () => {
    const after = next(endTurn(playing('Kasia', 'Ola')));

    expect(after.table?.turn).toMatchObject({ playerId: 'p1', step: 'guessing' });
  });

  it('is refused after the reveal, while paused and in the lobby', () => {
    const revealed = reveal(lockIn(playing('Kasia', 'Ola'), 'p2', 0));

    expect(refusal(() => endTurn(revealed))).toBe('not-guessing');
    expect(refusal(() => endTurn(setPaused(playing('Kasia', 'Ola'), true)))).toBe('paused');
    expect(refusal(() => endTurn(lobby('Kasia')))).toBe('not-playing');
  });
});

describe('disableSong', () => {
  it('gives the same player the next card, free, and keeps the song out of their timeline', () => {
    const state = playing('Kasia', 'Ola');
    const after = disableSong(state);

    expect(after.table?.turn).toMatchObject({ playerId: 'p2', step: 'guessing', gap: null, card: DECK[3] });
    expect(after.table?.discard).toEqual([DECK[2]]);
    expect(after.players.map(({ tokens }) => tokens)).toEqual([2, 2]);
  });

  it('is refused after the lock-in, while paused, with an empty deck and in the lobby', () => {
    const started = playing('Kasia', 'Ola');

    expect(refusal(() => disableSong(reveal(lockIn(started, 'p2', 0))))).toBe('not-guessing');
    expect(refusal(() => disableSong(setPaused(started, true)))).toBe('paused');
    expect(refusal(() => disableSong({ ...started, table: { ...started.table!, deck: [] } }))).toBe('deck-empty');
    expect(refusal(() => disableSong(lobby('Kasia')))).toBe('not-playing');
  });
});

describe('playFor', () => {
  it('locks the gap and reveals for the active player, with the same answer check as a phone', () => {
    const state = playing('Kasia', 'Ola');
    // The active card is "Song 3" by "Artist 3", 1992; Ola's timeline holds 1977
    const played = playFor(state, 1, { title: 'song 3', artist: 'Artist 3' });

    expect(played.table?.turn).toMatchObject({ step: 'revealed', gap: 1, outcome: 'right' });
    expect(played.players[1].timeline.map(({ year }) => year)).toEqual([1977, 1992]);
    expect(played.players[1].tokens).toBe(3);
  });

  it('discards the card on a wrong gap', () => {
    const played = playFor(playing('Kasia', 'Ola'), 0);

    expect(played.table?.turn.outcome).toBe('wrong');
    expect(played.table?.discard).toEqual([DECK[2]]);
  });

  it('refuses a bad gap and a pause', () => {
    expect(refusal(() => playFor(playing('Kasia', 'Ola'), 5))).toBe('bad-gap');
    expect(refusal(() => playFor(setPaused(playing('Kasia', 'Ola'), true), 0))).toBe('paused');
  });
});

describe('removePlayer', () => {
  it('takes a player out of the lobby and remembers the seat', () => {
    const state = removePlayer(lobby('Kasia', 'Ola'), 'p1');

    expect(state.players.map(({ id }) => id)).toEqual(['p2']);
    expect(state.removed).toEqual([{ id: 'p1', token: 't1' }]);
  });

  it('frees the name of a removed player', () => {
    const state = removePlayer(lobby('Kasia'), 'p1');

    expect(joinLobby(state, { name: 'Kasia', id: 'x', token: 'x', joinedAt: AT }).ok).toBe(true);
  });

  it('refuses an unknown player', () => {
    expect(refusal(() => removePlayer(lobby('Kasia'), 'nope'))).toBe('no-player');
  });

  it('removes a player who is not active: leaves the order, the cards go to the discard pile, the turn stays', () => {
    const state = playing('Kasia', 'Ola', 'Tomek');
    // Order p2, p3, p1: p2 is active, p1 is last
    const after = removePlayer(state, 'p1');

    expect(after.table?.order).toEqual(['p2', 'p3']);
    expect(after.table?.turn).toBe(state.table?.turn);
    expect(after.table?.turnIndex).toBe(0);
    expect(after.players.map(({ id }) => id)).toEqual(['p2', 'p3']);
    expect(after.table?.discard).toEqual([DECK[2]]);
  });

  it('moves the pointer back when a player before it is removed', () => {
    const second = next(reveal(lockIn(playing('Kasia', 'Ola', 'Tomek'), 'p2', 0)));
    // Order p2, p3, p1: p3 is active at index 1; removing p2 (index 0) keeps p3 active at index 0
    const after = removePlayer(second, 'p2');

    expect(after.table).toMatchObject({ order: ['p3', 'p1'], turnIndex: 0 });
    expect(after.table?.turn.playerId).toBe('p3');
  });

  it('starts the next turn at once, with a new card, when the active player is removed', () => {
    const state = playing('Kasia', 'Ola', 'Tomek');
    const after = removePlayer(state, 'p2');

    expect(after.table?.order).toEqual(['p3', 'p1']);
    expect(after.table?.turn).toMatchObject({ playerId: 'p3', step: 'guessing', gap: null });
    expect(after.table?.turn.card).toEqual(DECK[4]);
    // The guessed card and the removed player's timeline card are out
    expect(after.table?.discard).toEqual([DECK[0], DECK[3]]);
    expect(after.table?.round).toBe(1);
  });

  it('starts a new round with the late players when the last player of the order is removed', () => {
    const late = joinLate(next(reveal(lockIn(playing('Kasia', 'Ola'), 'p2', 0))), 'Tomek', 'p3');
    // p1 is active (last in the order p2, p1); Tomek waits for the next round
    const after = removePlayer(late, 'p1');

    expect(after.table).toMatchObject({ order: ['p2', 'p3'], pending: [], round: 2, turnIndex: 0 });
    expect(after.table?.turn.playerId).toBe('p2');
  });

  it('ends a pause when the active player is removed: a new song starts', () => {
    const after = removePlayer(setPaused(playing('Kasia', 'Ola'), true), 'p2');

    expect(after.table?.paused).toBe(false);
  });

  it('does not discard a card twice when the active player is removed after a right reveal', () => {
    const revealed = reveal(lockIn(playing('Kasia', 'Ola', 'Tomek'), 'p2', 1));
    const after = removePlayer(revealed, 'p2');

    expect(after.table?.discard).toEqual([DECK[0], DECK[3]]);
  });

  it('keeps the game with no active turn when the last player is removed', () => {
    const state = playing('Kasia');
    const after = removePlayer(state, 'p1');

    expect(after.players).toEqual([]);
    expect(after.table).toMatchObject({ order: [] });
    expect(after.table?.turn).toMatchObject({ step: 'revealed', outcome: 'ended' });
    expect(refusal(() => next(after))).toBe('no-players');
  });

  it('lets "Next" go on with a late player after the last player was removed', () => {
    const empty = removePlayer(playing('Kasia'), 'p1');
    const after = next(joinLate(empty, 'Ola', 'p2'));

    expect(after.table).toMatchObject({ order: ['p2'], pending: [], round: 2 });
    expect(after.table?.turn).toMatchObject({ playerId: 'p2', step: 'guessing' });
  });

  it('removes a late player who waits for the next round', () => {
    const late = joinLate(playing('Kasia', 'Ola'), 'Tomek', 'p3');
    const after = removePlayer(late, 'p3');

    expect(after.table?.pending).toEqual([]);
    expect(after.table?.order).toEqual(['p2', 'p1']);
    expect(after.table?.discard).toHaveLength(1);
  });

  it('ends the game when the next turn has no card to draw', () => {
    const state = start(lobby('Kasia', 'Ola'), { cards: DECK.slice(0, 3), editions: [], random: FIRST });
    const after = removePlayer(state, 'p2');

    expect(after.phase).toBe('ended');
    expect(after.result).toEqual([{ playerId: 'p1', place: 1 }]);
  });

  it('ends the game when the active player leaves at the end of a round and someone is at the target', () => {
    // Order p2, p1. Both reach 2 cards with a right gap; the target is 2.
    const state = start({ ...lobby('Kasia', 'Ola'), target: 2 }, { cards: DECK, editions: [], random: FIRST });
    const second = next(reveal(lockIn(state, 'p2', 1)));
    const lastTurn = lockIn(second, 'p1', 1);

    expect(removePlayer(lastTurn, 'p1').phase).toBe('ended');
  });

  it('refuses to remove a player after the game has ended', () => {
    const state = start(lobby('Kasia', 'Ola'), { cards: DECK.slice(0, 3), editions: [], random: FIRST });
    const ended = removePlayer(state, 'p2');

    expect(refusal(() => removePlayer(ended, 'p1'))).toBe('not-playing');
  });
});

describe('late player', () => {
  it('gets a starting card and 2 tokens at once, but is not in the order until the next round', () => {
    const state = playing('Kasia', 'Ola');
    const late = joinLate(state, 'Tomek', 'p3');

    expect(late.players[2]).toMatchObject({ id: 'p3', tokens: 2, timeline: [DECK[3]] });
    expect(late.table).toMatchObject({ order: ['p2', 'p1'], pending: ['p3'] });
    expect(late.table?.deck).toEqual(DECK.slice(4));
  });

  it('joins the end of the order when "Next" wraps past the last player', () => {
    const late = joinLate(playing('Kasia', 'Ola'), 'Tomek', 'p3');
    const second = next(reveal(lockIn(late, 'p2', 0)));

    expect(second.table).toMatchObject({ order: ['p2', 'p1'], pending: ['p3'], round: 1 });
    const third = next(reveal(lockIn(second, 'p1', 0)));

    expect(third.table).toMatchObject({ order: ['p2', 'p1', 'p3'], pending: [], round: 2, turnIndex: 0 });
    expect(third.table?.turn.playerId).toBe('p2');
  });

  it('plays after the others in the next round', () => {
    const late = joinLate(playing('Kasia', 'Ola'), 'Tomek', 'p3');
    const round2 = [0, 1].reduce((state, i) => next(reveal(lockIn(state, state.table!.order[i], 0))), late);
    const third = next(reveal(lockIn(round2, 'p2', 0)));
    const fourth = next(reveal(lockIn(third, 'p1', 0)));

    expect(fourth.table?.turn.playerId).toBe('p3');
  });

  it('refuses the name of a player in the game and an eleventh player', () => {
    const state = start(lobby('Kasia', 'Ola'), {
      cards: Array.from({ length: 20 }, (_, i) => card(i + 1, 1950 + i)),
      editions: [],
      random: FIRST,
    });

    expect(joinLobby(state, { name: 'OLA', id: 'x', token: 'x', joinedAt: AT })).toEqual({
      ok: false,
      error: 'name-taken',
    });
    const full = Array.from({ length: 8 }).reduce<GameState>((s, _, i) => joinLate(s, `Late ${i}`, `l${i}`), state);
    expect(joinLobby(full, { name: 'Last', id: 'x', token: 'x', joinedAt: AT })).toEqual({
      ok: false,
      error: 'lobby-full',
    });
  });

  it('is refused when the deck has no card left for the starting card', () => {
    const state = start(lobby('Kasia', 'Ola'), { cards: DECK.slice(0, 4), editions: [], random: FIRST });
    const afterNext = next(reveal(lockIn(state, 'p2', 0)));

    expect(joinLobby(afterNext, { name: 'Tomek', id: 'x', token: 'x', joinedAt: AT })).toEqual({
      ok: false,
      error: 'no-cards',
    });
  });

  it('adds a player without a phone: same rules, flagged', () => {
    const result = joinLobby(playing('Kasia', 'Ola'), {
      name: 'Babcia',
      id: 'p3',
      token: 'x',
      joinedAt: AT,
      phone: false,
    });

    expect(result.ok && result.player).toMatchObject({ name: 'Babcia', phone: false, tokens: 2 });
  });
});
