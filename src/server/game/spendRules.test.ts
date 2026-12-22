import { answerAsk } from './ask';
import { setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { playMove } from './move';
import { spendRefusal, spendsOf } from './spendRules';
import { newGame, type Card, type GameState, type Player } from './state';
import { claimSteal, passSteal } from './steal';
import { confirmSelection, reveal, select, start } from './turn';

const AT = '2026-12-07T18:00:00.000Z';
const NOW = 1_000_000;

const card = (n: number, year: number): Card => ({
  spotifyId: `song-${n}`,
  title: `Song ${n}`,
  artist: `Artist ${n}`,
  year,
});
const DECK = [card(1, 1980), card(2, 1970), card(3, 2000), card(4, 1990), card(5, 1960), card(6, 2010)];

const withPlayer = (state: GameState, id: string, change: Partial<Player>): GameState => ({
  ...state,
  players: state.players.map((player) => (player.id === id ? { ...player, ...change } : player)),
});

/** p2 is the Active player. Everybody has 3 tokens. */
const playing = (): GameState => {
  const lobby = ['Kasia', 'Ola', 'Tomek'].reduce((state, name, i) => {
    const result = joinLobby(state, { name, id: `p${i + 1}`, playerKey: `t${i + 1}`, joinedAt: AT });

    if (!result.ok) {
      throw new Error(result.error);
    }

    return result.state;
  }, newGame());
  const started = start(lobby, { cards: DECK, collections: [], random: () => 0 });

  return ['p1', 'p2', 'p3'].reduce((state, id) => withPlayer(state, id, { tokens: 3 }), started);
};

const stealWindow = (state = playing()): GameState =>
  playMove(
    state,
    { kind: 'answer', playerId: 'p2', position: 1, answer: { title: '', artist: '' }, by: 'player' },
    NOW,
  );

const withTurnSkip = (state: GameState): GameState => ({
  ...state,
  players: [...state.players, { ...state.players[0], id: 'p9', playerKey: 't9' }],
  table: { ...state.table!, turnSkip: ['p9'] },
});

describe('spendRefusal', () => {
  it('lets only the Active player skip, in the placing step', () => {
    expect(spendRefusal(playing(), { spend: 'skip', playerId: 'p2' })).toBeNull();
    expect(spendRefusal(select(playing(), 'p2', 0), { spend: 'skip', playerId: 'p2' })).toBeNull();
    expect(spendRefusal(playing(), { spend: 'skip', playerId: 'p1' })).toBe('not-your-turn');
    expect(spendRefusal(stealWindow(), { spend: 'skip', playerId: 'p2' })).toBe('not-your-turn');
    expect(spendRefusal(withPlayer(playing(), 'p2', { tokens: 0 }), { spend: 'skip', playerId: 'p2' })).toBe(
      'no-tokens',
    );
  });

  describe.each([
    { who: 'with a phone', phone: true },
    { who: 'who is a Phoneless player', phone: false },
  ])('the Trade in the Turn of a player $who', ({ phone }) => {
    const placing = withPlayer(playing(), 'p2', { phone });
    const confirmed = confirmSelection(placing, 'p2', 1);
    const open = stealWindow(placing);
    const beforeReveal: [string, GameState][] = [
      ['no Selection yet', placing],
      ['a Selection', select(placing, 'p2', 1)],
      ['a Confirmed selection', confirmed],
      ...(phone ? [['the Answer step after TAK', answerAsk(confirmed, 'p2', true, NOW)] as [string, GameState]] : []),
      ['the Steal window', open],
      ['a Thief who selects', claimSteal(open, 'p3', NOW + 1)],
    ];

    it.each(beforeReveal)('waits for the Reveal with %s, and the others can trade', (_step, state) => {
      expect(spendRefusal(state, { spend: 'trade', playerId: 'p2' })).toBe('not-revealed');
      expect(spendRefusal(state, { spend: 'trade', playerId: 'p1' })).toBeNull();
    });

    it('is allowed after the Reveal, also for the others', () => {
      expect(spendRefusal(reveal(open), { spend: 'trade', playerId: 'p2' })).toBeNull();
      expect(spendRefusal(reveal(open), { spend: 'trade', playerId: 'p1' })).toBeNull();
    });
  });

  it('refuses a Trade with 2 tokens and of an unknown player', () => {
    expect(spendRefusal(withPlayer(playing(), 'p1', { tokens: 2 }), { spend: 'trade', playerId: 'p1' })).toBe(
      'no-tokens',
    );
    expect(spendRefusal(playing(), { spend: 'trade', playerId: 'nobody' })).toBe('no-player');
  });

  it('lets other players steal in the open Steal window, also with a Turn skip', () => {
    const open = stealWindow();
    const steal = (playerId: string, nowMs = NOW + 1) => ({ spend: 'steal', playerId, nowMs }) as const;

    expect(spendRefusal(open, steal('p1'))).toBeNull();
    expect(spendRefusal(withTurnSkip(open), steal('p9'))).toBeNull();
    expect(spendRefusal(open, steal('p2'))).toBe('own-turn');
    expect(spendRefusal(playing(), steal('p1'))).toBe('not-stealing');
    expect(spendRefusal(open, steal('p1', open.table!.turn.stealWindow!.endsAt!))).toBe('not-stealing');
    expect(spendRefusal(passSteal(open, 'p1', NOW + 1), steal('p1'))).toBe('already-passed');
    expect(spendRefusal(claimSteal(open, 'p3', NOW + 1), steal('p1'))).toBe('steal-taken');
    expect(spendRefusal(withPlayer(open, 'p1', { tokens: 0 }), steal('p1'))).toBe('no-tokens');
  });

  it('refuses every spend in a paused game, in the lobby and with an empty deck', () => {
    const paused = setPaused(playing(), true, NOW);
    const empty: GameState = { ...playing(), table: { ...playing().table!, deck: [], upcoming: [] } };

    expect(spendRefusal(paused, { spend: 'trade', playerId: 'p1' })).toBe('paused');
    expect(spendRefusal(paused, { spend: 'skip', playerId: 'p2' })).toBe('paused');
    expect(spendRefusal(newGame(), { spend: 'trade', playerId: 'p1' })).toBe('not-playing');
    expect(spendRefusal(empty, { spend: 'trade', playerId: 'p1' })).toBe('deck-empty');
    expect(spendRefusal(empty, { spend: 'skip', playerId: 'p2' })).toBe('deck-empty');
  });
});

describe('spendsOf', () => {
  it('says what a player may spend tokens on now', () => {
    expect(spendsOf(playing(), 'p2', NOW)).toEqual({ canSkipSong: true, canTrade: false, canSteal: false });
    expect(spendsOf(stealWindow(), 'p2', NOW)).toEqual({ canSkipSong: false, canTrade: false, canSteal: false });
    expect(spendsOf(stealWindow(), 'p1', NOW)).toEqual({ canSkipSong: false, canTrade: true, canSteal: true });
    expect(spendsOf(reveal(stealWindow()), 'p2', NOW)).toEqual({
      canSkipSong: false,
      canTrade: true,
      canSteal: false,
    });
    expect(spendsOf(newGame(), 'p1', NOW)).toEqual({ canSkipSong: false, canTrade: false, canSteal: false });
  });

  it('allows Skip and Trade while the Deck is empty but cards still wait to load', () => {
    const loading: GameState = { ...playing(), table: { ...playing().table!, deck: [], upcoming: ['song-9'] } };

    expect(spendsOf(loading, 'p2', NOW)).toEqual({ canSkipSong: true, canTrade: false, canSteal: false });
    expect(spendsOf(loading, 'p1', NOW)).toEqual({ canSkipSong: false, canTrade: true, canSteal: false });
  });
});
