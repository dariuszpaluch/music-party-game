import { answerAsk } from './ask';
import { finishClocks, nextDeadline, settleClock, stopAutoAdvance } from './clock';
import { setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { setSettings } from './settings';
import { trade } from './spend';
import { newGame, type Card, type GameState } from './state';
import { startSteal } from './steal';
import { judgeAnswer, lockIn, next, pickGap, selectGap, start } from './turn';
import { undoLast, recordUndo } from './undo';
import { hostView, playerView } from './views';

const AT = '2026-12-07T18:00:00.000Z';
const NOW = 1_000_000;
const GAP_PICK_MS = 60_000;
const card = (n: number, year: number): Card => ({ spotifyId: `song-${n}`, title: `Song ${n}`, artist: 'x', year });

const placing = (): GameState => {
  const lobby = ['Kasia', 'Ola'].reduce((state, name, i) => {
    const result = joinLobby(state, { name, id: `p${i + 1}`, playerKey: `t${i + 1}`, joinedAt: AT });

    if (!result.ok) {
      throw new Error(result.error);
    }

    return result.state;
  }, newGame());
  const cards = [card(1, 1980), card(2, 1970), card(3, 1990), card(4, 1960), card(5, 2000)];

  return settleClock(start(lobby, { cards, collections: [], random: () => 0 }), NOW);
};

const turnOf = (state: GameState) => state.table!.turn;
const tick = (state: GameState, at: number): GameState => finishClocks(state, at)?.state ?? state;

describe('the position-pick clock', () => {
  it('starts with the turn, with the "position pick" setting (60 s by default)', () => {
    expect(turnOf(placing()).clock).toEqual({ name: 'gapPick', endsAt: NOW + GAP_PICK_MS, leftMs: null, ms: 60_000 });

    const slower = setSettings(placing(), { times: { gapPick: 90 } });
    expect(turnOf(slower).clock?.endsAt).toBe(NOW + GAP_PICK_MS);
    expect(turnOf(settleClock(next(tick(slower, NOW + GAP_PICK_MS)), NOW + 70_000)).clock).toMatchObject({
      endsAt: NOW + 70_000 + 90_000,
      ms: 90_000,
    });
  });

  it('drops the card when it runs out: nobody gets a token, the host goes on with "Następny"', () => {
    const state = placing();

    expect(tick(state, NOW + GAP_PICK_MS - 1)).toBe(state);
    const done = finishClocks(state, NOW + GAP_PICK_MS)!;
    expect(done.move).toBe('reveal');
    expect(turnOf(done.state)).toMatchObject({
      step: 'revealed',
      outcome: 'timeout',
      position: null,
      clock: null,
      answer: null,
    });
    expect(done.state.table!.droppedCards).toEqual([card(3, 1990)]);
    expect(done.state.players.map(({ tokens, timeline }) => [tokens, timeline.length])).toEqual(
      state.players.map(({ tokens, timeline }) => [tokens, timeline.length]),
    );
    expect(turnOf(next(done.state)).step).toBe('placing');
  });

  it('takes the selected position as confirmed when it runs out: the ask step starts with its full clock', () => {
    const selected = selectGap(placing(), 'p2', 1, NOW + 1_000);
    expect(turnOf(selected)).toMatchObject({ position: null, selected: 1, clock: { name: 'gapPick' } });
    expect(hostView(selected, NOW).table!.turn).toMatchObject({ position: null, pickedGap: null, selectedGap: 1 });
    expect(playerView(selected, 'p2', NOW)).toMatchObject({ selectedGap: 1 });
    expect(playerView(selected, 'p1', NOW)).toMatchObject({ selectedGap: null });

    const done = finishClocks(selected, NOW + GAP_PICK_MS)!;
    expect(done.move).toBeNull();
    const title = settleClock(done.state, NOW + GAP_PICK_MS);
    expect(turnOf(title)).toMatchObject({ step: 'placing', position: 1, outcome: null, ask: 'open' });
    expect(turnOf(title).clock).toEqual({
      name: 'ask',
      endsAt: NOW + GAP_PICK_MS + 10_000,
      leftMs: null,
      ms: 10_000,
    });
    expect(title.table!.droppedCards).toEqual([]);
  });

  it('refuses a selection after the deadline, from another player and while paused', () => {
    const state = placing();
    expect(() => selectGap(state, 'p2', 0, NOW + GAP_PICK_MS)).toThrow('time-over');
    expect(() => selectGap(state, 'p1', 0, NOW)).toThrow('not-your-turn');
    expect(() => selectGap(setPaused(state, true, NOW), 'p2', 0, NOW)).toThrow('paused');
  });

  it('keeps the selection over an undo of the lock-in, and a new turn starts with none', () => {
    const picked = settleClock(pickGap(selectGap(placing(), 'p2', 1), 'p2', 0), NOW);
    expect(turnOf(picked)).toMatchObject({ position: 0, selected: 0 });
    const locked = recordUndo(picked, 'lock-in', 'p2', startSteal(lockIn(picked, 'p2', 0), NOW, 0));
    expect(turnOf(undoLast(locked, NOW))).toMatchObject({ step: 'placing', position: 0, selected: 0 });
    expect(turnOf(next(locked)).selected).toBeNull();
  });

  it('freezes while paused and runs the rest after the resume', () => {
    const paused = setPaused(placing(), true, NOW + 20_000);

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
    const open = settleClock(startSteal(lockIn(placing(), 'p2', 1), NOW + 5_000, 10_000), NOW + 5_000);

    expect(turnOf(open)).toMatchObject({ step: 'stealing', clock: null });
    expect(nextDeadline(open)).toBe(NOW + 15_000);
    expect(finishClocks(open, NOW + 15_000)).toMatchObject({ move: 'reveal' });
  });

  it('starts again with its full time after an undo brings the placing step back', () => {
    const state = placing();
    const timedOut = recordUndo(state, 'reveal', 'p2', tick(state, NOW + GAP_PICK_MS));

    const back = settleClock(undoLast(timedOut, NOW + 70_000), NOW + 70_000);

    expect(turnOf(back)).toMatchObject({ step: 'placing', clock: { endsAt: NOW + 130_000, leftMs: null } });
  });

  it('starts paused when a turn begins in a paused game, and not at all outside a game', () => {
    const state = placing();
    const fresh = { ...state, table: { ...state.table!, paused: true, turn: { ...turnOf(state), clock: null } } };

    expect(turnOf(settleClock(fresh, NOW)).clock).toMatchObject({ endsAt: null, leftMs: GAP_PICK_MS });
    expect(settleClock(newGame(), NOW)).toEqual(newGame());
  });
});

describe('the Answer step clock', () => {
  const TAP = NOW + 10_000;
  const ANSWER_MS = 20_000;
  const toAnswerStep = (state: GameState): GameState =>
    settleClock(answerAsk(settleClock(pickGap(state, 'p2', 1), TAP), 'p2', true, TAP), TAP);
  const typing = (): GameState => toAnswerStep(placing());

  it('starts at TAK, with the Answer step setting (20 s by default), and replaces the ask clock', () => {
    expect(turnOf(typing())).toMatchObject({
      step: 'placing',
      position: 1,
      clock: { name: 'answerStep', endsAt: TAP + ANSWER_MS, leftMs: null, ms: ANSWER_MS },
    });
    expect(hostView(typing(), TAP).table!.turn.clock).toEqual({
      name: 'answerStep',
      remainingMs: ANSWER_MS,
      frozen: false,
      durationMs: ANSWER_MS,
    });
    const slower = setSettings(placing(), { times: { answerType: 30 } });
    expect(turnOf(toAnswerStep(slower)).clock?.ms).toBe(30_000);
  });

  it('takes the time of the answer mode: 10 s out loud, 20 s typed', () => {
    const voice = setSettings(placing(), { answerMode: 'voice' });
    expect(turnOf(toAnswerStep(voice)).clock).toMatchObject({ endsAt: TAP + 10_000, ms: 10_000 });
    const tuned = setSettings(voice, { times: { answerVoice: 15, answerType: 40 } });
    expect(turnOf(toAnswerStep(tuned)).clock?.ms).toBe(15_000);
  });

  it('does not move a running Answer step clock when the mode or an Answer step time changes', () => {
    const changed = setSettings(typing(), { answerMode: 'voice', times: { answerType: 60, answerVoice: 5 } });
    expect(turnOf(settleClock(changed, TAP + 3_000)).clock).toMatchObject({ endsAt: TAP + ANSWER_MS, ms: ANSWER_MS });
  });

  it('keeps its deadline when the player taps another position', () => {
    const changed = settleClock(pickGap(typing(), 'p2', 0), TAP + 5_000);

    expect(turnOf(changed)).toMatchObject({ position: 0, clock: { name: 'answerStep', endsAt: TAP + ANSWER_MS } });
  });

  it('locks the position in with an empty answer that waits for the host when it runs out, and opens the steal window as after a lock-in', () => {
    const state = typing();

    expect(tick(state, TAP + ANSWER_MS - 1)).toBe(state);
    const done = finishClocks(state, TAP + ANSWER_MS, 10_000)!;
    expect(done.move).toBe('lock-in');
    expect(turnOf(done.state)).toMatchObject({
      step: 'stealing',
      position: 1,
      answer: { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false },
      stealEndsAt: TAP + ANSWER_MS + 10_000,
    });
    expect(turnOf(settleClock(done.state, TAP + ANSWER_MS)).clock).toBeNull();
  });

  it('reveals at once when nobody can steal (no steal window)', () => {
    const done = finishClocks(typing(), TAP + ANSWER_MS, 0)!;

    expect(turnOf(done.state)).toMatchObject({
      step: 'revealed',
      position: 1,
      answer: { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false },
    });
  });

  it('locks in the position selected after "Wróć" when it runs out, not the one confirmed before', () => {
    const reselected = selectGap(typing(), 'p2', 0, TAP + 5_000);
    expect(turnOf(reselected)).toMatchObject({ position: 1, selected: 0 });

    const done = finishClocks(reselected, TAP + ANSWER_MS, 0)!;
    expect(turnOf(done.state)).toMatchObject({ step: 'revealed', position: 0 });
  });

  it('freezes while paused and runs the rest after the resume', () => {
    const paused = setPaused(typing(), true, TAP + 8_000);

    expect(turnOf(paused).clock).toMatchObject({ name: 'answerStep', endsAt: null, leftMs: 12_000 });
    expect(tick(paused, TAP + 999_999)).toBe(paused);
    const resumed = setPaused(paused, false, TAP + 50_000);
    expect(nextDeadline(resumed)).toBe(TAP + 62_000);
  });

  it('refuses a lock-in with an answer after the deadline, and accepts one before it', () => {
    const answer = { title: 'Song 3', artist: 'x' };

    expect(lockIn(typing(), 'p2', 1, answer, TAP + ANSWER_MS - 1).table!.turn.answer).toMatchObject(answer);
    expect(() => lockIn(typing(), 'p2', 1, answer, TAP + ANSWER_MS)).toThrow('time-over');
  });

  it('undo of the lock-in (or of the timeout) brings back the Answer step with its full time', () => {
    const state = typing();
    const timedOut = finishClocks(state, TAP + ANSWER_MS, 10_000)!;
    const recorded = recordUndo(state, timedOut.move!, 'p2', timedOut.state);

    const back = settleClock(undoLast(recorded, TAP + 60_000), TAP + 60_000);

    expect(turnOf(back)).toMatchObject({
      step: 'placing',
      position: 1,
      clock: { name: 'answerStep', endsAt: TAP + 80_000 },
    });
  });

  it('goes back to the position-pick clock (with its full time) when the player trades: the position is no longer right', () => {
    const rich = { ...typing(), players: typing().players.map((p) => ({ ...p, tokens: 3 })) };
    const traded = settleClock(trade(rich, 'p2'), TAP + 5_000);

    expect(turnOf(traded)).toMatchObject({
      position: null,
      clock: { name: 'gapPick', endsAt: TAP + 5_000 + GAP_PICK_MS },
    });
  });
});

describe('the auto-advance clock', () => {
  const AUTO_MS = 20_000;
  const END = NOW + GAP_PICK_MS;
  const revealed = (): GameState => settleClock(finishClocks(placing(), END)!.state, END);

  const awaitingVerdict = (): GameState => {
    const typing = settleClock(answerAsk(settleClock(pickGap(placing(), 'p2', 1), NOW), 'p2', true, NOW), NOW);

    return settleClock(finishClocks(typing, NOW + 20_000, 0)!.state, NOW + 20_000);
  };

  it('starts with the reveal, with the "auto-advance" setting (20 s by default)', () => {
    expect(turnOf(revealed()).clock).toEqual({ name: 'autoAdvance', endsAt: END + AUTO_MS, leftMs: null, ms: AUTO_MS });
    const slower = setSettings(placing(), { times: { autoAdvance: 30 } });
    expect(turnOf(settleClock(finishClocks(slower, END)!.state, END)).clock?.ms).toBe(30_000);
  });

  it('starts the next turn when it runs out, as the host\'s "Następny" does', () => {
    const state = revealed();

    expect(tick(state, END + AUTO_MS - 1)).toBe(state);
    const done = finishClocks(state, END + AUTO_MS)!;
    expect(done.move).toBe('next');
    expect(turnOf(done.state)).toMatchObject({ playerId: 'p1', step: 'placing', position: null, clock: null });
    expect(done.state.table!.turnIndex).toBe(1);
  });

  it('waits while the host verdict is open and starts after it', () => {
    const open = awaitingVerdict();
    expect(turnOf(open)).toMatchObject({ step: 'revealed', answer: { verdict: 'pending' }, clock: null });
    expect(nextDeadline(open)).toBeNull();

    const judged = settleClock(judgeAnswer(open, false), NOW + 30_000);
    expect(turnOf(judged).clock).toEqual({
      name: 'autoAdvance',
      endsAt: NOW + 30_000 + AUTO_MS,
      leftMs: null,
      ms: AUTO_MS,
    });
  });

  it('stops for this reveal only: no clock, and a new turn is not stopped', () => {
    const stopped = stopAutoAdvance(revealed());

    expect(turnOf(stopped).clock).toBeNull();
    expect(turnOf(settleClock(stopped, END + 1)).clock).toBeNull();
    expect(nextDeadline(stopped)).toBeNull();
    const after = settleClock(next(stopped), END + 5_000);
    expect(turnOf(after)).toMatchObject({ autoAdvanceStopped: false, clock: { name: 'gapPick' } });
  });

  it('refuses to stop outside a reveal', () => {
    expect(() => stopAutoAdvance(placing())).toThrow();
  });

  it('freezes while paused and keeps the time left over the resume', () => {
    const paused = setPaused(revealed(), true, END + 8_000);

    expect(turnOf(paused).clock).toMatchObject({ name: 'autoAdvance', endsAt: null, leftMs: 12_000 });
    expect(tick(paused, END + 999_999)).toBe(paused);
    const resumed = setPaused(paused, false, END + 50_000);
    expect(turnOf(resumed).clock?.endsAt).toBe(END + 62_000);
  });

  it('undo of the auto-advance brings the reveal back with a full clock', () => {
    const state = revealed();
    const done = finishClocks(state, END + AUTO_MS)!;
    const undone = settleClock(
      undoLast(recordUndo(state, done.move!, null, done.state), END + AUTO_MS + 1_000),
      END + AUTO_MS + 1_000,
    );

    expect(turnOf(undone)).toMatchObject({ step: 'revealed', clock: { name: 'autoAdvance', ms: AUTO_MS } });
    expect(turnOf(undone).clock?.endsAt).toBe(END + AUTO_MS + 1_000 + AUTO_MS);
  });
});
