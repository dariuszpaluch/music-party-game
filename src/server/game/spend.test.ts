import { HttpError } from '@home/core';

import { setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { skip, trade } from './spend';
import { newGame, type Card, type GameState, type Player } from './state';
import { lockIn, reveal, selectGap, start } from './turn';

const AT = '2026-12-07T18:00:00.000Z';
/** Always the first choice: `shuffle` then turns [a, b] into [b, a]. */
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
const DECK = [card(1, 1977), card(2, 1983), card(3, 1992), card(4, 2018), card(5, 1990), card(6, 1975)];

/**
 * Kasia (p1) and Ola (p2). Ola plays first with card 3 (1992). Ola holds card 1 (1977), Kasia card 2 (1983).
 * The deck is [4 (2018), 5 (1990), 6 (1975)].
 * @param cards - Deck to start with.
 */
const playing = (cards: Card[] = DECK): GameState => {
  const lobby = ['Kasia', 'Ola'].reduce((state, name, i) => {
    const result = joinLobby(state, { name, id: `p${i + 1}`, token: `t${i + 1}`, joinedAt: AT });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  }, newGame());
  return start(lobby, { cards, editions: [], random: FIRST });
};

/**
 * A copy of the game with a change to one player.
 * @param state - The game.
 * @param id - Player id.
 * @param change - New fields.
 */
const withPlayer = (state: GameState, id: string, change: Partial<Player>): GameState => ({
  ...state,
  players: state.players.map((player) => (player.id === id ? { ...player, ...change } : player)),
});
const playerOf = (state: GameState, id: string): Player => state.players.find((player) => player.id === id)!;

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
  throw new Error('not refused');
};

describe('skip', () => {
  it('costs 1 token, discards the card and gives the same player the next card', () => {
    const before = playing();

    const after = skip(before, 'p2');

    expect(playerOf(after, 'p2').tokens).toBe(1);
    const { table } = after;
    expect(table!.discard).toEqual([card(3, 1992)]);
    expect(table!.deck).toEqual([card(5, 1990), card(6, 1975)]);
    expect(table!.turn).toMatchObject({
      playerId: 'p2',
      card: card(4, 2018),
      step: 'guessing',
      gap: null,
      answer: null,
    });
    expect(table!.turnIndex).toBe(before.table!.turnIndex);
  });

  it('can be repeated until the tokens are gone', () => {
    const twice = skip(skip(playing(), 'p2'), 'p2');

    expect(playerOf(twice, 'p2').tokens).toBe(0);
    expect(twice.table!.turn.card).toEqual(card(5, 1990));
    expect(refusal(() => skip(twice, 'p2'))).toBe('no-tokens');
  });

  it('is refused for a player who is not the active one', () => {
    expect(refusal(() => skip(playing(), 'p1'))).toBe('not-your-turn');
  });

  it('is refused after the reveal', () => {
    const revealed = reveal(lockIn(playing(), 'p2', 0));

    expect(refusal(() => skip(revealed, 'p2'))).toBe('not-your-turn');
  });

  it('is refused with no tokens', () => {
    expect(refusal(() => skip(withPlayer(playing(), 'p2', { tokens: 0 }), 'p2'))).toBe('no-tokens');
  });

  it('is refused while paused', () => {
    expect(refusal(() => skip(setPaused(playing(), true), 'p2'))).toBe('paused');
  });

  it('is refused with an empty deck and costs nothing then', () => {
    const state = playing(DECK.slice(0, 3));

    expect(refusal(() => skip(state, 'p2'))).toBe('deck-empty');
    expect(playerOf(state, 'p2').tokens).toBe(2);
  });
});

describe('trade', () => {
  /** The game with Kasia (p1, card 1983) holding the given tokens and timeline years. */
  const kasia = (tokens: number, years: number[] = [1983]): GameState =>
    withPlayer(playing(), 'p1', { tokens, timeline: years.map((year, i) => card(10 + i, year)) });
  const yearsOf = (state: GameState, id: string): number[] => playerOf(state, id).timeline.map(({ year }) => year);

  it('costs 3 tokens and puts the top card of the deck on the timeline, on any turn', () => {
    const after = trade(kasia(3), 'p1');

    expect(playerOf(after, 'p1').tokens).toBe(0);
    expect(yearsOf(after, 'p1')).toEqual([1983, 2018]);
    expect(after.table!.deck).toEqual([card(5, 1990), card(6, 1975)]);
    // The song of the turn is not touched
    expect(after.table!.turn.card).toEqual(card(3, 1992));
    expect(after.table!.discard).toEqual([]);
  });

  it('keeps the other tokens', () => {
    expect(playerOf(trade(kasia(5), 'p1'), 'p1').tokens).toBe(2);
  });

  /** Kasia trades; the top card of the deck has year `top`. Returns her years after the trade. */
  const placed = (years: number[], top: number): number[] => {
    const deck = [...DECK.slice(0, 3), card(9, top)];
    const state = withPlayer(playing(deck), 'p1', { tokens: 3, timeline: years.map((year, i) => card(10 + i, year)) });
    return yearsOf(trade(state, 'p1'), 'p1');
  };

  it('places the card first, in the middle and last', () => {
    expect(placed([1980, 2000], 1970)).toEqual([1970, 1980, 2000]);
    expect(placed([1980, 2000], 1990)).toEqual([1980, 1990, 2000]);
    expect(placed([1980, 2000], 2010)).toEqual([1980, 2000, 2010]);
  });

  it('puts a card of the same year after the cards of that year', () => {
    const after = trade(kasia(3, [2010, 2018]), 'p1');

    expect(yearsOf(after, 'p1')).toEqual([2010, 2018, 2018]);
    expect(playerOf(after, 'p1').timeline[2]).toEqual(card(4, 2018));
  });

  it('notes the trade for the TV, counting up', () => {
    const once = trade(kasia(6), 'p1');
    const twice = trade(once, 'p1');

    expect(once.table!.lastTrade).toEqual({ id: 1, playerId: 'p1', card: card(4, 2018) });
    expect(twice.table!.lastTrade).toEqual({ id: 2, playerId: 'p1', card: card(5, 1990) });
  });

  it('drops the gap the active player selected: the new card shifts the gaps', () => {
    const selected = selectGap(withPlayer(playing(), 'p2', { tokens: 3 }), 'p2', 1);
    expect(trade(selected, 'p2').table!.turn).toMatchObject({ gap: null, selected: null });
  });

  it('works for the active player while they guess, and after the reveal', () => {
    const guessing = trade(withPlayer(playing(), 'p2', { tokens: 3 }), 'p2');
    expect(playerOf(guessing, 'p2').timeline).toHaveLength(2);
    expect(guessing.table!.turn.card).toEqual(card(3, 1992));

    const revealed = trade(reveal(lockIn(withPlayer(playing(), 'p2', { tokens: 3 }), 'p2', 0)), 'p2');
    expect(playerOf(revealed, 'p2').tokens).toBe(0);
  });

  it('is refused with 2 tokens and costs nothing then', () => {
    const state = kasia(2);

    expect(refusal(() => trade(state, 'p1'))).toBe('no-tokens');
    expect(playerOf(state, 'p1').tokens).toBe(2);
  });

  it('is refused while paused', () => {
    expect(refusal(() => trade(setPaused(kasia(3), true), 'p1'))).toBe('paused');
  });

  it('is refused with an empty deck', () => {
    const empty = { ...kasia(3), table: { ...kasia(3).table!, deck: [] } };

    expect(refusal(() => trade(empty, 'p1'))).toBe('deck-empty');
  });

  it('is refused in the lobby', () => {
    expect(refusal(() => trade(newGame(), 'p1'))).toBe('not-playing');
  });

  it('is refused for an unknown player', () => {
    expect(refusal(() => trade(kasia(3), 'nobody'))).toBe('no-player');
  });
});
