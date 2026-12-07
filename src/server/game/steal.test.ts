import { HttpError } from '@home/core';
import { STEAL_MS } from '../../shared/game';
import { removePlayer, setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { steal as stealAt, startSteal, finishSteal } from './steal';
import { trade } from './spend';
import { newGame, type Card, type GameState, type Player } from './state';
import { lockIn, start } from './turn';
import { hostView, playerView } from './views';

const AT = '2026-12-07T18:00:00.000Z';
/** Always the first choice: `shuffle` then turns [p1, p2, p3] into [p2, p3, p1]. */
const FIRST = () => 0;
const NOW = 1_000_000;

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
// Order p2, p3, p1. p2 holds 1980 and plays first with card 4 (1990); p3 holds 1970, p1 holds 2000. Deck: 5, 6.
const DECK = [card(1, 1980), card(2, 1970), card(3, 2000), card(4, 1990), card(5, 1960), card(6, 2010)];

/**
 * A game of Ola (p2, active), Tomek (p3) and Kasia (p1), everybody with 2 tokens. The active timeline is [1980], so
 * gap 0 is wrong (1990 is later), gap 1 is right.
 */
const playing = (): GameState => {
  const lobby = ['Kasia', 'Ola', 'Tomek'].reduce((state, name, i) => {
    const result = joinLobby(state, { name, id: `p${i + 1}`, token: `t${i + 1}`, joinedAt: AT });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  }, newGame());
  return start(lobby, { cards: DECK, editions: [], random: FIRST });
};

/** The window after the lock-in of `gap`. */
const window = (gap: number, state = playing(), typed?: { title: string; artist: string }): GameState =>
  startSteal(lockIn(state, 'p2', gap, typed), NOW);

const withPlayer = (state: GameState, id: string, change: Partial<Player>): GameState => ({
  ...state,
  players: state.players.map((player) => (player.id === id ? { ...player, ...change } : player)),
});
const playerOf = (state: GameState, id: string): Player => state.players.find((player) => player.id === id)!;
const turnOf = (state: GameState) => state.table!.turn;

/** Runs a rule and returns the code it refused with. */
const refusal = (rule: () => unknown): string => {
  try {
    rule();
  } catch (error) {
    if (error instanceof HttpError) return error.message;
    throw error;
  }
  throw new Error('not refused');
};

/** A pick at `at` (default: inside the window). */
const steal = (state: GameState, playerId: string, gap: number, at = NOW + 1_000): GameState =>
  stealAt(state, playerId, gap, at);

/** The window ends: the reveal. */
const end = (state: GameState): GameState => finishSteal(state, NOW + STEAL_MS);

describe('the steal window', () => {
  it('opens at the lock-in with a 10 s deadline', () => {
    const open = window(1);

    expect(STEAL_MS).toBe(10_000);
    expect(turnOf(open)).toMatchObject({ step: 'stealing', gap: 1, stealEndsAt: NOW + 10_000, steals: [] });
  });

  it('reveals at once when nobody can steal (no phone, or no token)', () => {
    const noTokens = withPlayer(withPlayer(playing(), 'p1', { tokens: 0 }), 'p3', { phone: false });

    expect(turnOf(window(1, noTokens)).step).toBe('revealed');
    // The active player's own tokens do not count
    const alone = withPlayer(withPlayer(playing(), 'p1', { tokens: 0 }), 'p3', { tokens: 0 });
    expect(turnOf(window(0, alone))).toMatchObject({ step: 'revealed', outcome: 'wrong' });
  });

  it('does not reveal before the deadline, and reveals after it', () => {
    const open = window(1);

    expect(finishSteal(open, NOW + STEAL_MS - 1)).toBe(open);
    expect(turnOf(finishSteal(open, NOW + STEAL_MS)).step).toBe('revealed');
  });

  it('freezes on pause and gets a new deadline on resume', () => {
    const paused = setPaused(window(1), true, NOW + 4_000);

    expect(turnOf(paused)).toMatchObject({ stealRemaining: 6_000, stealEndsAt: null });
    expect(finishSteal(paused, NOW + 999_999)).toBe(paused);
    const resumed = setPaused(paused, false, NOW + 50_000);
    expect(turnOf(resumed)).toMatchObject({ stealRemaining: null, stealEndsAt: NOW + 56_000 });
  });
});

describe('steal', () => {
  it('pays the token at once and records the gap', () => {
    const stolen = steal(window(1), 'p3', 0);

    expect(playerOf(stolen, 'p3').tokens).toBe(1);
    expect(turnOf(stolen).steals).toEqual([{ playerId: 'p3', gap: 0 }]);
  });

  it('lets a late (pending) player steal', () => {
    const state = window(1);
    const late = { ...playerOf(state, 'p1'), id: 'p9', token: 't9' };
    const withLate: GameState = {
      ...state,
      players: [...state.players, late],
      table: { ...state.table!, pending: ['p9'] },
    };

    expect(turnOf(steal(withLate, 'p9', 0)).steals).toEqual([{ playerId: 'p9', gap: 0 }]);
  });

  it('refuses with a clear code', () => {
    const open = window(1);
    expect(refusal(() => steal(playing(), 'p3', 0))).toBe('not-stealing');
    expect(refusal(() => steal(open, 'p2', 0))).toBe('own-turn');
    expect(refusal(() => steal(open, 'p3', 1))).toBe('gap-taken');
    expect(refusal(() => steal(steal(open, 'p3', 0), 'p1', 0))).toBe('gap-taken');
    expect(refusal(() => steal(steal(open, 'p3', 0), 'p3', 0))).toBe('already-stole');
    expect(refusal(() => steal(withPlayer(open, 'p3', { tokens: 0 }), 'p3', 0))).toBe('no-tokens');
    expect(refusal(() => steal(open, 'p3', 5))).toBe('bad-gap');
    expect(refusal(() => steal(setPaused(open, true, NOW), 'p3', 0))).toBe('paused');
    expect(refusal(() => steal(end(open), 'p3', 0))).toBe('not-stealing');
  });

  it('refuses a trade by the active player, but not by others', () => {
    const open = window(1);
    const rich = withPlayer(withPlayer(open, 'p2', { tokens: 3 }), 'p3', { tokens: 3 });

    expect(refusal(() => trade(rich, 'p2'))).toBe('locked-in');
    expect(playerOf(trade(rich, 'p3'), 'p3').timeline).toHaveLength(2);
  });
});

describe('the reveal with steals', () => {
  it('keeps the card for the active player who was right; challengers still lose the token', () => {
    const revealed = end(steal(window(1), 'p3', 0));

    expect(turnOf(revealed)).toMatchObject({ outcome: 'right', stolenBy: null });
    expect(playerOf(revealed, 'p2').timeline.map((c) => c.year)).toEqual([1980, 1990]);
    expect(playerOf(revealed, 'p3')).toMatchObject({ tokens: 1, stats: { steals: 0 } });
    expect(playerOf(revealed, 'p3').timeline).toHaveLength(1);
  });

  it('gives the card to a challenger with a right gap when the active player was wrong', () => {
    // Active is wrong at gap 0; p3 steals gap 1 (right)
    const revealed = end(steal(window(0), 'p3', 1));

    expect(turnOf(revealed)).toMatchObject({ outcome: 'wrong', stolenBy: 'p3' });
    expect(playerOf(revealed, 'p3').timeline.map((c) => c.year)).toEqual([1970, 1990]);
    expect(playerOf(revealed, 'p3')).toMatchObject({ tokens: 1, stats: { steals: 1 } });
    expect(playerOf(revealed, 'p2').timeline).toHaveLength(1);
    expect(revealed.table!.discard).toEqual([]);
  });

  it('discards the card when the active player and every challenger were wrong', () => {
    // Timeline [1970, 1975, 2000] and card 1990: only gap 2 is right; the active player picks 0, p3 picks 3
    const longer = withPlayer(playing(), 'p2', { timeline: [card(1, 1970), card(7, 1975), card(8, 2000)] });
    const revealed = end(steal(window(0, longer), 'p3', 3));

    expect(turnOf(revealed)).toMatchObject({ outcome: 'wrong', stolenBy: null });
    expect(revealed.table!.discard).toEqual([card(4, 1990)]);
    expect(playerOf(revealed, 'p3').tokens).toBe(1);
    expect(playerOf(revealed, 'p3').stats.steals).toBe(0);
  });

  it('gives the card to the first challenger when two are right', () => {
    // Timeline [1970, 1990, 2000] and card 1990: gaps 1 and 2 are both right
    const same = withPlayer(playing(), 'p2', { timeline: [card(1, 1970), card(7, 1990), card(8, 2000)] });
    const both = steal(steal(window(0, same), 'p3', 2), 'p1', 1);
    const revealed = end(both);

    expect(turnOf(revealed).stolenBy).toBe('p3');
    expect(playerOf(revealed, 'p3').timeline.map((c) => c.year)).toEqual([1970, 1990]);
    expect(playerOf(revealed, 'p1')).toMatchObject({ tokens: 1, stats: { steals: 0 } });
  });

  it('counts a same-year neighbour as a right gap for a challenger', () => {
    const longer = withPlayer(playing(), 'p2', { timeline: [card(1, 1970), card(7, 1990), card(8, 2000)] });
    const revealed = end(steal(window(0, longer), 'p3', 1));

    expect(turnOf(revealed).stolenBy).toBe('p3');
  });

  it('keeps the title/artist token of the active player', () => {
    const revealed = end(steal(window(0, playing(), { title: 'Song 4', artist: 'Artist 4' }), 'p3', 1));

    expect(playerOf(revealed, 'p2').tokens).toBe(3);
  });
});

describe('the window and other changes', () => {
  it('refunds the tokens and starts the next turn when the active player is removed', () => {
    const after = removePlayer(steal(window(1), 'p3', 0), 'p2');

    expect(playerOf(after, 'p3').tokens).toBe(2);
    expect(turnOf(after)).toMatchObject({ step: 'guessing', playerId: 'p3', steals: [] });
    expect(after.table!.discard).toContainEqual(card(4, 1990));
  });

  it('does not refund the challengers when the active player is removed after the reveal', () => {
    const revealed = end(steal(window(1), 'p3', 0));
    const after = removePlayer(revealed, 'p2');

    expect(playerOf(after, 'p3').tokens).toBe(1);
  });

  it('refuses a pick after the deadline, before the timer fires', () => {
    expect(refusal(() => steal(window(1), 'p3', 0, NOW + STEAL_MS))).toBe('not-stealing');
  });

  it('ignores the pick of a challenger who was removed', () => {
    const after = end(removePlayer(steal(window(0), 'p3', 1), 'p3'));

    expect(turnOf(after)).toMatchObject({ outcome: 'wrong', stolenBy: null });
    expect(after.table!.discard).toContainEqual(card(4, 1990));
  });

  it('shows the picks and the time left, and nothing of the song', () => {
    const open = steal(window(0), 'p3', 1);
    const view = playerView(open, 'p1', NOW + 3_000);

    expect(hostView(open, NOW + 3_000).table!.turn.steal).toEqual({
      remainingMs: 7_000,
      frozen: false,
      durationMs: 10_000,
      picks: [{ playerId: 'p3', gap: 1 }],
    });
    for (const shown of [hostView(open), view]) {
      expect(JSON.stringify(shown)).not.toContain('track-4');
      expect(JSON.stringify(shown)).not.toContain('Song 4');
    }
    const frozen = hostView(setPaused(open, true, NOW + 4_000), NOW + 99_000).table!.turn.steal;
    expect(frozen).toMatchObject({ remainingMs: 6_000, frozen: true });
  });

  it('says in the reveal which picks were right', () => {
    const revealed = end(steal(window(0), 'p3', 1));

    expect(hostView(revealed).table!.turn.reveal).toMatchObject({
      stolenBy: 'p3',
      steals: [{ playerId: 'p3', gap: 1, right: true }],
    });
  });
});
