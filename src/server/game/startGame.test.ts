import { card, lobby, refusal } from '../testing/gameFixtures';
import { start } from './startGame';
import { newGame } from './state';

const DECK = [card(1, 1977), card(2, 1983), card(3, 1992), card(4, 2018), card(5, 1990), card(6, 1975)];

describe('start', () => {
  const started = start(lobby('Kasia', 'Ola', 'Tomek'), { cards: DECK, collections: ['fx-oldies'], random: () => 0 });

  it('sets a random turn order and deals one face-up starting card per player in that order', () => {
    const table = started.table!;
    expect(started.phase).toBe('playing');
    expect(table.order).toEqual(['p2', 'p3', 'p1']);
    expect(started.players.map(({ id, timeline }) => [id, timeline])).toEqual([
      ['p1', [card(3, 1992)]],
      ['p2', [card(1, 1977)]],
      ['p3', [card(2, 1983)]],
    ]);
  });

  it('starts round 1 with the first player of the order placing the next card', () => {
    const table = started.table!;
    expect(table.round).toBe(1);
    expect(table.turnIndex).toBe(0);
    expect(table.turn).toEqual({
      id: expect.any(String),
      playerId: 'p2',
      card: card(4, 2018),
      step: 'placing',
      position: null,
      selection: null,
      outcome: null,
      cover: null,
      problem: null,
      durationMs: null,
      answer: null,
      steals: [],
      stealWindow: null,
      thief: null,
      passed: [],
      stolenBy: null,
      autoAdvanceStopped: false,
      ask: null,
      clock: null,
    });
    expect(table.deck).toEqual([card(5, 1990), card(6, 1975)]);
    expect(table.droppedCards).toEqual([]);
    expect(table.collections).toEqual(['fx-oldies']);
  });

  it('refuses without players, with too few cards and when the game runs already', () => {
    expect(refusal(() => start(newGame(), { cards: DECK, collections: [], random: () => 0 }))).toBe('no-players');
    expect(
      refusal(() => start(lobby('Kasia', 'Ola'), { cards: DECK.slice(0, 2), collections: [], random: () => 0 })),
    ).toBe('deck-empty');
    expect(refusal(() => start(started, { cards: DECK, collections: [], random: () => 0 }))).toBe('already-started');
  });

  it('lets one player play alone', () => {
    expect(start(lobby('Kasia'), { cards: DECK, collections: [], random: () => 0 }).table!.order).toEqual(['p1']);
  });

  it('gives each player 2 tokens at the start and the table a target of 10', () => {
    expect(started.players.map(({ tokens }) => tokens)).toEqual([2, 2, 2]);
    expect(started.table!.target).toBe(10);
    expect(lobby('Kasia').players[0].tokens).toBe(2);
  });
});
