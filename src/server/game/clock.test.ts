import { card, lobby, runningGame, startedGame, withPlayer } from '../testing/gameFixtures';
import { answerAsk } from './ask';
import { finishClocks, nextDeadline, settleClock, stopAutoAdvance } from './clock';
import { setPaused } from './hostActions';
import { playMove } from './move';
import { next } from './nextTurn';
import { setSettings } from './settings';
import { newGame, type PlayingGame, type StartedGame } from './state';
import { placingTurnOf, playingGame, withTurn } from './table';
import { judgeAnswer, giveAnswer, confirmSelection, select } from './turn';
import { undoLast } from './undo';
import { tvView, playerView } from './views';

const NOW = 1_000_000;
const SELECTION_MS = 60_000;

const placing = (): PlayingGame => {
  const cards = [card(1, 1980), card(2, 1970), card(3, 1990), card(4, 1960), card(5, 2000)];

  return settleClock(runningGame(lobby('Kasia', 'Ola'), cards), NOW);
};

const turnOf = (state: StartedGame) => state.table.turn;
const tick = (state: PlayingGame, at: number): StartedGame => startedGame(playMove(state, { kind: 'clock-end' }, at));
const noWindow = (state: PlayingGame): PlayingGame => setSettings(state, { times: { steal: 0 } });

describe('the Selection clock', () => {
  it('starts with the turn, with the "selection" setting (60 s by default)', () => {
    expect(turnOf(placing()).clock).toEqual({
      name: 'selection',
      endsAt: NOW + SELECTION_MS,
      leftMs: null,
      ms: 60_000,
    });

    const slower = setSettings(placing(), { times: { selection: 90 } });
    expect(turnOf(slower).clock?.endsAt).toBe(NOW + SELECTION_MS);
    expect(turnOf(settleClock(next(playingGame(tick(slower, NOW + SELECTION_MS))), NOW + 70_000)).clock).toMatchObject({
      endsAt: NOW + 70_000 + 90_000,
      ms: 90_000,
    });
  });

  it('drops the card when it runs out: nobody gets a token, the host goes on with "Następny"', () => {
    const state = placing();

    expect(tick(state, NOW + SELECTION_MS - 1)).toBe(state);
    const done = finishClocks(state, NOW + SELECTION_MS)!;
    expect(tick(state, NOW + SELECTION_MS).undo.at(-1)).toMatchObject({ move: 'reveal', player: 'Ola' });
    expect(turnOf(done.state)).toMatchObject({
      step: 'revealed',
      outcome: 'timeout',
      position: null,
      clock: null,
      answer: null,
    });
    expect(done.state.table.droppedCards).toEqual([card(3, 1990)]);
    expect(done.state.players.map(({ tokens, timeline }) => [tokens, timeline.length])).toEqual(
      state.players.map(({ tokens, timeline }) => [tokens, timeline.length]),
    );
    expect(turnOf(next(playingGame(done.state))).step).toBe('placing');
  });

  it('takes the Selection as the Confirmed selection when it runs out: the ask step starts with its full clock', () => {
    const withSelection = select(placing(), 'p2', 1, NOW + 1_000);
    expect(turnOf(withSelection)).toMatchObject({ position: null, selection: 1, clock: { name: 'selection' } });
    expect(tvView(withSelection, NOW).table!.turn).toMatchObject({
      position: null,
      confirmedSelection: null,
      selection: 1,
    });
    expect(playerView(withSelection, 'p2', { nowMs: NOW })).toMatchObject({ selection: 1 });
    expect(playerView(withSelection, 'p1', { nowMs: NOW })).toMatchObject({ selection: null });

    const done = finishClocks(withSelection, NOW + SELECTION_MS)!;
    expect(tick(withSelection, NOW + SELECTION_MS).undo).toEqual(withSelection.undo);
    const title = settleClock(done.state, NOW + SELECTION_MS);
    expect(turnOf(title)).toMatchObject({ step: 'placing', position: 1, ask: 'open' });
    expect(turnOf(title).clock).toEqual({
      name: 'ask',
      endsAt: NOW + SELECTION_MS + 10_000,
      leftMs: null,
      ms: 10_000,
    });
    expect(title.table.droppedCards).toEqual([]);
  });

  it('takes an old saved Selection between two Cards of the same year through every clock to the Reveal', () => {
    const sameYear = withPlayer(noWindow(placing()), 'p2', { timeline: [card(11, 1990), card(12, 1990)] });
    const saved = withTurn(sameYear, { ...placingTurnOf(sameYear.table), selection: 1 });
    const asked = settleClock(playingGame(tick(saved, NOW + SELECTION_MS)), NOW + SELECTION_MS);
    expect(turnOf(asked)).toMatchObject({ position: 1, ask: 'open' });

    expect(turnOf(tick(asked, NOW + SELECTION_MS + 10_000))).toMatchObject({ step: 'revealed', outcome: 'right' });
    const answering = settleClock(answerAsk(asked, 'p2', true, NOW + SELECTION_MS), NOW + SELECTION_MS);
    expect(turnOf(tick(answering, NOW + 2 * SELECTION_MS))).toMatchObject({ step: 'revealed', outcome: 'right' });
  });

  it('refuses a selection after the deadline, from another player and while paused', () => {
    const state = placing();
    expect(() => select(state, 'p2', 0, NOW + SELECTION_MS)).toThrow('time-over');
    expect(() => select(state, 'p1', 0, NOW)).toThrow('not-your-turn');
    expect(() => select(setPaused(state, true, NOW), 'p2', 0, NOW)).toThrow('paused');
  });

  it('keeps the Selection over an undo of the Answer, and a new turn starts with none', () => {
    const confirmed = settleClock(confirmSelection(select(placing(), 'p2', 1), 'p2', 0), NOW);
    expect(turnOf(confirmed)).toMatchObject({ position: 0, selection: 0 });
    const answered = playMove(
      noWindow(confirmed),
      { kind: 'answer', playerId: 'p2', position: 0, answer: { title: '', artist: '' }, by: 'player' },
      NOW,
    );
    expect(turnOf(undoLast(answered, NOW))).toMatchObject({ step: 'placing', position: 0, selection: 0 });
    expect(turnOf(next(playingGame(answered)))).toMatchObject({ selection: null });
  });

  it('freezes while paused and runs the rest after the resume', () => {
    const paused = setPaused(placing(), true, NOW + 20_000);

    expect(turnOf(paused).clock).toMatchObject({ endsAt: null, leftMs: 40_000 });
    expect(nextDeadline(paused)).toBeNull();
    expect(tick(paused, NOW + 999_999)).toBe(paused);
    expect(tvView(paused, NOW + 999_999).table!.turn.clock).toEqual({
      name: 'selection',
      remainingMs: 40_000,
      frozen: true,
      durationMs: 60_000,
    });
    const resumed = setPaused(paused, false, NOW + 500_000);
    expect(nextDeadline(resumed)).toBe(NOW + 540_000);
    expect(turnOf(tick(resumed, NOW + 540_000))).toMatchObject({ outcome: 'timeout' });
  });

  it('stops at the Answer: the steal window has its own deadline', () => {
    const answer = { title: '', artist: '' };
    const answered = playMove(
      placing(),
      { kind: 'answer', playerId: 'p2', position: 1, answer, by: 'player' },
      NOW + 5_000,
    );
    const open = settleClock(playingGame(answered), NOW + 5_000);

    expect(turnOf(open)).toMatchObject({ step: 'stealing', clock: null });
    expect(nextDeadline(open)).toBe(NOW + 15_000);
    expect(tick(open, NOW + 15_000).undo.at(-1)).toMatchObject({ move: 'reveal', player: 'Ola' });
  });

  it('starts again with its full time after an undo brings the placing step back', () => {
    const state = placing();
    const timedOut = tick(state, NOW + SELECTION_MS);

    const back = settleClock(undoLast(timedOut, NOW + 70_000), NOW + 70_000);

    expect(turnOf(back)).toMatchObject({ step: 'placing', clock: { endsAt: NOW + 130_000, leftMs: null } });
  });

  it('starts paused when a turn begins in a paused game, and not at all outside a game', () => {
    const state = placing();
    const fresh = { ...state, table: { ...state.table, paused: true, turn: { ...turnOf(state), clock: null } } };

    expect(turnOf(settleClock(fresh, NOW)).clock).toMatchObject({ endsAt: null, leftMs: SELECTION_MS });
    expect(settleClock(newGame(), NOW)).toEqual(newGame());
  });
});

describe('the Answer step clock', () => {
  const TAP = NOW + 10_000;
  const ANSWER_MS = 20_000;
  const toAnswerStep = (state: PlayingGame): PlayingGame =>
    settleClock(answerAsk(settleClock(confirmSelection(state, 'p2', 1), TAP), 'p2', true, TAP), TAP);
  const typing = (): PlayingGame => toAnswerStep(placing());

  it('starts at TAK, with the Answer step setting (20 s by default), and replaces the ask clock', () => {
    expect(turnOf(typing())).toMatchObject({
      step: 'placing',
      position: 1,
      clock: { name: 'answerStep', endsAt: TAP + ANSWER_MS, leftMs: null, ms: ANSWER_MS },
    });
    expect(tvView(typing(), TAP).table!.turn.clock).toEqual({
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
    const changed = settleClock(confirmSelection(typing(), 'p2', 0), TAP + 5_000);

    expect(turnOf(changed)).toMatchObject({ position: 0, clock: { name: 'answerStep', endsAt: TAP + ANSWER_MS } });
  });

  it('gives an empty Answer that waits for the host when it runs out, and opens the steal window as after an Answer', () => {
    const state = typing();

    expect(tick(state, TAP + ANSWER_MS - 1)).toBe(state);
    const done = tick(state, TAP + ANSWER_MS);
    expect(done.undo.at(-1)?.move).toBe('answer');
    expect(turnOf(done)).toMatchObject({
      step: 'stealing',
      position: 1,
      answer: { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false },
      stealWindow: { endsAt: TAP + ANSWER_MS + 10_000 },
    });
    expect(turnOf(settleClock(done, TAP + ANSWER_MS)).clock).toBeNull();
  });

  it('reveals at once when nobody can steal (no steal window)', () => {
    const done = tick(noWindow(typing()), TAP + ANSWER_MS);

    expect(turnOf(done)).toMatchObject({
      step: 'revealed',
      position: 1,
      answer: { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false },
    });
  });

  it('gives the Answer at the Confirmed selection when it runs out, also in a saved game with a newer Selection', () => {
    const saved = withTurn(typing(), { ...placingTurnOf(typing().table), selection: 0 });

    const done = tick(noWindow(saved), TAP + ANSWER_MS);
    expect(turnOf(done)).toMatchObject({ step: 'revealed', position: 1 });
  });

  it('freezes while paused and runs the rest after the resume', () => {
    const paused = setPaused(typing(), true, TAP + 8_000);

    expect(turnOf(paused).clock).toMatchObject({ name: 'answerStep', endsAt: null, leftMs: 12_000 });
    expect(tick(paused, TAP + 999_999)).toBe(paused);
    const resumed = setPaused(paused, false, TAP + 50_000);
    expect(nextDeadline(resumed)).toBe(TAP + 62_000);
  });

  it('refuses an Answer with a title after the deadline, and accepts one before it', () => {
    const answer = { title: 'Song 3', artist: 'Artist 3' };

    expect(giveAnswer(typing(), 'p2', 1, answer, TAP + ANSWER_MS - 1).table.turn.answer).toMatchObject(answer);
    expect(() => giveAnswer(typing(), 'p2', 1, answer, TAP + ANSWER_MS)).toThrow('time-over');
  });

  it('undo of the Answer (or of the timeout) brings back the Answer step with its full time', () => {
    const state = typing();
    const timedOut = tick(state, TAP + ANSWER_MS);

    const back = settleClock(undoLast(timedOut, TAP + 60_000), TAP + 60_000);

    expect(turnOf(back)).toMatchObject({
      step: 'placing',
      position: 1,
      clock: { name: 'answerStep', endsAt: TAP + 80_000 },
    });
  });
});

describe('the auto-advance clock', () => {
  const AUTO_MS = 20_000;
  const END = NOW + SELECTION_MS;
  const revealed = (): PlayingGame => settleClock(playingGame(finishClocks(placing(), END)!.state), END);

  const awaitingVerdict = (): PlayingGame => {
    const typing = settleClock(answerAsk(settleClock(confirmSelection(placing(), 'p2', 1), NOW), 'p2', true, NOW), NOW);

    return settleClock(playingGame(tick(noWindow(typing), NOW + 20_000)), NOW + 20_000);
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
    expect(tick(state, END + AUTO_MS).undo.at(-1)).toMatchObject({ move: 'next', player: null });
    expect(turnOf(done.state)).toMatchObject({ playerId: 'p1', step: 'placing', position: null, clock: null });
    expect(done.state.table.turnIndex).toBe(1);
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
    expect(turnOf(after)).toMatchObject({ step: 'placing', clock: { name: 'selection' } });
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
    const done = tick(state, END + AUTO_MS);
    const undone = settleClock(undoLast(done, END + AUTO_MS + 1_000), END + AUTO_MS + 1_000);

    expect(turnOf(undone)).toMatchObject({ step: 'revealed', clock: { name: 'autoAdvance', ms: AUTO_MS } });
    expect(turnOf(undone).clock?.endsAt).toBe(END + AUTO_MS + 1_000 + AUTO_MS);
  });
});
