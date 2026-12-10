import { finishClocks, nextDeadline, settleClock } from './clock';
import { setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { setSettings } from './settings';
import { newGame, type Card, type GameState } from './state';
import { startSteal } from './steal';
import { lockIn, next, start } from './turn';
import { undoLast, recordUndo } from './undo';
import { hostView } from './views';

const AT = '2026-12-07T18:00:00.000Z';
const NOW = 1_000_000;
const GAP_PICK_MS = 60_000;
const card = (n: number, year: number): Card => ({ trackId: `track-${n}`, title: `Song ${n}`, artist: 'x', year });

/** Ola (p2, active, holds 1980) and Kasia (p1); Ola guesses card 3 (1990). Deck: 4, 5. The gap pick runs from NOW. */
const guessing = (): GameState => {
  const lobby = ['Kasia', 'Ola'].reduce((state, name, i) => {
    const result = joinLobby(state, { name, id: `p${i + 1}`, token: `t${i + 1}`, joinedAt: AT });
    if (!result.ok) throw new Error(result.error);
    return result.state;
  }, newGame());
  const cards = [card(1, 1980), card(2, 1970), card(3, 1990), card(4, 1960), card(5, 2000)];
  return settleClock(start(lobby, { cards, editions: [], random: () => 0 }), NOW);
};
const turnOf = (state: GameState) => state.table!.turn;
/** What the timer does at `at`: the rule of the clock that ran out, or the same state. */
const tick = (state: GameState, at: number): GameState => finishClocks(state, at)?.state ?? state;

describe('the gap-pick clock', () => {
  it('starts with the turn, with the "gap pick" setting (60 s by default)', () => {
    expect(turnOf(guessing()).clock).toEqual({ name: 'gapPick', endsAt: NOW + GAP_PICK_MS, leftMs: null, ms: 60_000 });

    const slower = setSettings(guessing(), { times: { gapPick: 90 } });
    expect(turnOf(slower).clock?.endsAt).toBe(NOW + GAP_PICK_MS);
    expect(turnOf(settleClock(next(tick(slower, NOW + GAP_PICK_MS)), NOW + 70_000)).clock).toMatchObject({
      endsAt: NOW + 70_000 + 90_000,
      ms: 90_000,
    });
  });

  it('drops the card when it runs out: nobody gets a token, the host goes on with "Następny"', () => {
    const state = guessing();

    expect(tick(state, NOW + GAP_PICK_MS - 1)).toBe(state);
    const done = finishClocks(state, NOW + GAP_PICK_MS)!;
    expect(done.move).toBe('reveal');
    expect(turnOf(done.state)).toMatchObject({ step: 'revealed', outcome: 'timeout', gap: null, clock: null });
    expect(done.state.table!.discard).toEqual([card(3, 1990)]);
    expect(done.state.players.map(({ tokens, timeline }) => [tokens, timeline.length])).toEqual(
      state.players.map(({ tokens, timeline }) => [tokens, timeline.length]),
    );
    // No steal window: a timeout has no lock-in
    expect(turnOf(next(done.state)).step).toBe('guessing');
  });

  it('freezes while paused and runs the rest after the resume', () => {
    const paused = setPaused(guessing(), true, NOW + 20_000);

    expect(turnOf(paused).clock).toMatchObject({ endsAt: null, leftMs: 40_000 });
    expect(nextDeadline(paused)).toBeNull();
    expect(tick(paused, NOW + 999_999)).toBe(paused);
    expect(hostView(paused, NOW + 999_999).table!.turn.clock).toEqual({
      name: 'gapPick',
      remainingMs: 40_000,
      frozen: true,
      durationMs: 60_000,
    });
    const resumed = setPaused(paused, false, NOW + 500_000);
    expect(nextDeadline(resumed)).toBe(NOW + 540_000);
    expect(turnOf(tick(resumed, NOW + 540_000)).outcome).toBe('timeout');
  });

  it('stops at the lock-in: the steal window has its own deadline', () => {
    const open = settleClock(startSteal(lockIn(guessing(), 'p2', 1), NOW + 5_000, 10_000), NOW + 5_000);

    expect(turnOf(open)).toMatchObject({ step: 'stealing', clock: null });
    expect(nextDeadline(open)).toBe(NOW + 15_000);
    expect(finishClocks(open, NOW + 15_000)).toMatchObject({ move: 'reveal' });
  });

  it('starts again with its full time after an undo brings the guess back', () => {
    const state = guessing();
    const timedOut = recordUndo(state, 'reveal', 'p2', tick(state, NOW + GAP_PICK_MS));

    const back = settleClock(undoLast(timedOut, NOW + 70_000), NOW + 70_000);

    expect(turnOf(back)).toMatchObject({ step: 'guessing', clock: { endsAt: NOW + 130_000, leftMs: null } });
  });

  it('starts paused when a turn begins in a paused game, and not at all outside a game', () => {
    const state = guessing();
    const fresh = { ...state, table: { ...state.table!, paused: true, turn: { ...turnOf(state), clock: null } } };

    expect(turnOf(settleClock(fresh, NOW)).clock).toMatchObject({ endsAt: null, leftMs: GAP_PICK_MS });
    expect(settleClock(newGame(), NOW)).toEqual(newGame());
  });
});
