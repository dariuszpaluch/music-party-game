import { finishClocks, nextDeadline, settleClock } from './clock';
import { setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { setSettings } from './settings';
import { trade } from './spend';
import { newGame, type Card, type GameState } from './state';
import { startSteal } from './steal';
import { lockIn, next, pickGap, start } from './turn';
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
    expect(turnOf(done.state)).toMatchObject({
      step: 'revealed',
      outcome: 'timeout',
      gap: null,
      clock: null,
      answer: null,
    });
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

describe('the title clock', () => {
  const TAP = NOW + 10_000;
  const TITLE_MS = 20_000;
  /** Ola taps gap 1 at `TAP`: the title step. */
  const typing = (): GameState => settleClock(pickGap(guessing(), 'p2', 1), TAP);

  it('starts at the tap of a gap, with the "title" setting (20 s by default), and replaces the gap-pick clock', () => {
    expect(turnOf(typing())).toMatchObject({
      step: 'guessing',
      gap: 1,
      clock: { name: 'title', endsAt: TAP + TITLE_MS, leftMs: null, ms: TITLE_MS },
    });
    expect(hostView(typing(), TAP).table!.turn.clock).toEqual({
      name: 'title',
      remainingMs: TITLE_MS,
      frozen: false,
      durationMs: TITLE_MS,
    });
    const slower = setSettings(guessing(), { times: { title: 30 } });
    expect(turnOf(settleClock(pickGap(slower, 'p2', 1), TAP)).clock?.ms).toBe(30_000);
  });

  it('keeps its deadline when the player taps another gap', () => {
    const changed = settleClock(pickGap(typing(), 'p2', 0), TAP + 5_000);

    expect(turnOf(changed)).toMatchObject({ gap: 0, clock: { name: 'title', endsAt: TAP + TITLE_MS } });
  });

  it('locks the gap in with an empty answer that waits for the host when it runs out, and opens the steal window as after a lock-in', () => {
    const state = typing();

    expect(tick(state, TAP + TITLE_MS - 1)).toBe(state);
    const done = finishClocks(state, TAP + TITLE_MS, 10_000)!;
    expect(done.move).toBe('lock-in');
    expect(turnOf(done.state)).toMatchObject({
      step: 'stealing',
      gap: 1,
      answer: { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false },
      stealEndsAt: TAP + TITLE_MS + 10_000,
    });
    expect(turnOf(settleClock(done.state, TAP + TITLE_MS)).clock).toBeNull();
  });

  it('reveals at once when nobody can steal (no steal window)', () => {
    const done = finishClocks(typing(), TAP + TITLE_MS, 0)!;

    expect(turnOf(done.state)).toMatchObject({
      step: 'revealed',
      gap: 1,
      answer: { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false },
    });
  });

  it('freezes while paused and runs the rest after the resume', () => {
    const paused = setPaused(typing(), true, TAP + 8_000);

    expect(turnOf(paused).clock).toMatchObject({ name: 'title', endsAt: null, leftMs: 12_000 });
    expect(tick(paused, TAP + 999_999)).toBe(paused);
    const resumed = setPaused(paused, false, TAP + 50_000);
    expect(nextDeadline(resumed)).toBe(TAP + 62_000);
  });

  it('refuses a lock-in with an answer after the deadline, and accepts one before it', () => {
    const answer = { title: 'Song 3', artist: 'x' };

    expect(lockIn(typing(), 'p2', 1, answer, TAP + TITLE_MS - 1).table!.turn.answer).toMatchObject(answer);
    expect(() => lockIn(typing(), 'p2', 1, answer, TAP + TITLE_MS)).toThrow('time-over');
  });

  it('undo of the lock-in (or of the timeout) brings back the title step with its full time', () => {
    const state = typing();
    const timedOut = finishClocks(state, TAP + TITLE_MS, 10_000)!;
    const recorded = recordUndo(state, timedOut.move, 'p2', timedOut.state);

    const back = settleClock(undoLast(recorded, TAP + 60_000), TAP + 60_000);

    expect(turnOf(back)).toMatchObject({ step: 'guessing', gap: 1, clock: { name: 'title', endsAt: TAP + 80_000 } });
  });

  it('goes back to the gap-pick clock (with its full time) when the player trades: the gap is no longer right', () => {
    const rich = { ...typing(), players: typing().players.map((p) => ({ ...p, tokens: 3 })) };
    const traded = settleClock(trade(rich, 'p2'), TAP + 5_000);

    expect(turnOf(traded)).toMatchObject({ gap: null, clock: { name: 'gapPick', endsAt: TAP + 5_000 + GAP_PICK_MS } });
  });
});
