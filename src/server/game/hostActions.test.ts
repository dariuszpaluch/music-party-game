import { JOINED_AT, card, join, lobby, refusal, runningGame, withPlayer } from '../testing/gameFixtures';
import { omitSong, requirePhoneless, setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { next } from './nextTurn';
import type { GameState } from './state';
import { giveAnswer, reveal } from './turn';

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

const playing = (...names: string[]): GameState => runningGame(lobby(...names), DECK);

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
    const phoneless = withPlayer(state, 'p2', { phone: false });

    expect(() => requirePhoneless(phoneless, 'p2')).not.toThrow();
    expect(refusal(() => requirePhoneless(phoneless, 'p1'))).toBe('has-phone');
    expect(refusal(() => requirePhoneless(phoneless, 'nobody'))).toBe('no-player');
  });
});

describe('Turn skip', () => {
  it('gets a starting card and 2 tokens at once, but is not in the order until the next round', () => {
    const state = playing('Kasia', 'Ola');
    const withTurnSkip = join(state, 'Tomek');

    expect(withTurnSkip.players[2]).toMatchObject({ id: 'p3', tokens: 2, timeline: [DECK[3]] });
    expect(withTurnSkip.table).toMatchObject({ order: ['p2', 'p1'], turnSkip: ['p3'] });
    expect(withTurnSkip.table?.deck).toEqual(DECK.slice(4));
  });

  it('joins the end of the order when "Next" wraps past the last player', () => {
    const withTurnSkip = join(playing('Kasia', 'Ola'), 'Tomek');
    const second = next(reveal(giveAnswer(withTurnSkip, 'p2', 0)));

    expect(second.table).toMatchObject({ order: ['p2', 'p1'], turnSkip: ['p3'], round: 1 });
    const third = next(reveal(giveAnswer(second, 'p1', 0)));

    expect(third.table).toMatchObject({ order: ['p2', 'p1', 'p3'], turnSkip: [], round: 2, turnIndex: 0 });
    expect(third.table?.turn.playerId).toBe('p2');
  });

  it('plays after the others in the next round', () => {
    const withTurnSkip = join(playing('Kasia', 'Ola'), 'Tomek');
    const round2 = [0, 1].reduce((state, i) => next(reveal(giveAnswer(state, state.table!.order[i], 0))), withTurnSkip);
    const third = next(reveal(giveAnswer(round2, 'p2', 0)));
    const fourth = next(reveal(giveAnswer(third, 'p1', 0)));

    expect(fourth.table?.turn.playerId).toBe('p3');
  });

  it('refuses the name of a player in the game and an eleventh player', () => {
    const state = runningGame(
      lobby('Kasia', 'Ola'),
      Array.from({ length: 20 }, (_, i) => card(i + 1, 1950 + i)),
    );

    expect(joinLobby(state, { name: 'OLA', id: 'x', playerKey: 'x', joinedAt: JOINED_AT })).toEqual({
      ok: false,
      error: 'name-taken',
    });
    const full = Array.from({ length: 8 }, (_, i) => `Gracz ${i}`).reduce((game, name) => join(game, name), state);
    expect(joinLobby(full, { name: 'Last', id: 'x', playerKey: 'x', joinedAt: JOINED_AT })).toEqual({
      ok: false,
      error: 'lobby-full',
    });
  });

  it('is refused when the deck has no card left for the starting card', () => {
    const state = runningGame(lobby('Kasia', 'Ola'), DECK.slice(0, 4));
    const afterNext = next(reveal(giveAnswer(state, 'p2', 0)));

    expect(joinLobby(afterNext, { name: 'Tomek', id: 'x', playerKey: 'x', joinedAt: JOINED_AT })).toEqual({
      ok: false,
      error: 'no-cards',
    });
  });

  it('adds a Phoneless player: same rules, flagged', () => {
    const result = joinLobby(playing('Kasia', 'Ola'), {
      name: 'Babcia',
      id: 'p3',
      playerKey: 'x',
      joinedAt: JOINED_AT,
      phone: false,
    });

    expect(result.ok && result.player).toMatchObject({ name: 'Babcia', phone: false, tokens: 2 });
  });
});
