import { STEAL_MS } from '../../shared/game';
import { answerAsk } from './ask';
import { finishClocks, nextDeadline, settleClock } from './clock';
import { setPaused } from './hostActions';
import { joinLobby } from './lobby';
import { playMove } from './move';
import { setSettings } from './settings';
import { newGame, type Card, type GameState } from './state';
import { giveAnswer, confirmSelection, start } from './turn';
import { undoLast } from './undo';
import { tvView, playerView } from './views';

const AT = '2026-12-07T18:00:00.000Z';
const NOW = 1_000_000;
const ASK_MS = 10_000;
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
const asking = (): GameState => settleClock(confirmSelection(placing(), 'p2', 1, NOW), NOW);
const sayNo = (state: GameState, at: number): GameState =>
  playMove(state, { kind: 'ask', playerId: 'p2', knows: false }, at);

describe('the ask step "Znasz tytuł i wykonawcę?"', () => {
  it('starts when a phone confirms its position, with a fixed 10 s clock that no setting changes', () => {
    expect(turnOf(asking())).toMatchObject({
      step: 'placing',
      position: 1,
      ask: 'open',
      clock: { name: 'ask', endsAt: NOW + ASK_MS, leftMs: null, ms: ASK_MS },
    });
    const slow = setSettings(placing(), { times: { answerType: 60, answerVoice: 60, selection: 180 } });
    expect(turnOf(settleClock(confirmSelection(slow, 'p2', 1, NOW), NOW)).clock?.ms).toBe(ASK_MS);
  });

  it('shows the step and its clock to the TV and to every phone', () => {
    const expected = {
      ask: 'open',
      confirmedSelection: 1,
      clock: { name: 'ask', remainingMs: 4_000, durationMs: ASK_MS },
    };
    expect(tvView(asking(), NOW + 6_000).table!.turn).toMatchObject(expected);
    expect(playerView(asking(), 'p1', NOW + 6_000)).toMatchObject({ table: { turn: expected } });
    expect(tvView(placing(), NOW).table!.turn.ask).toBeNull();
  });

  it('tells the phone how long TAK gives for the title in the host mode', () => {
    expect(playerView(asking(), 'p2', NOW)).toMatchObject({ answerMode: 'type', answerMs: 20_000 });
    const voice = setSettings(asking(), { answerMode: 'voice', times: { answerVoice: 15 } });
    expect(playerView(voice, 'p2', NOW)).toMatchObject({ answerMode: 'voice', answerMs: 15_000 });
  });

  it('is skipped for a Phoneless player: the Answer step starts as today', () => {
    const state = placing();
    const phoneless = { ...state, players: state.players.map((p) => (p.id === 'p2' ? { ...p, phone: false } : p)) };

    expect(turnOf(settleClock(confirmSelection(phoneless, 'p2', 1), NOW))).toMatchObject({
      ask: null,
      clock: { name: 'answerStep' },
    });
  });

  it('keeps the step when the player confirms another position', () => {
    expect(turnOf(settleClock(confirmSelection(asking(), 'p2', 0, NOW + 1_000), NOW + 1_000))).toMatchObject({
      position: 0,
      ask: 'open',
      clock: { name: 'ask', endsAt: NOW + ASK_MS },
    });
  });

  it('TAK starts the Answer step clock with the time of the host mode', () => {
    const yes = settleClock(answerAsk(asking(), 'p2', true, NOW + 3_000), NOW + 3_000);
    expect(turnOf(yes)).toMatchObject({
      step: 'placing',
      ask: 'yes',
      clock: { name: 'answerStep', endsAt: NOW + 3_000 + 20_000, ms: 20_000 },
    });
    const voice = setSettings(asking(), { answerMode: 'voice' });
    expect(turnOf(settleClock(answerAsk(voice, 'p2', true, NOW), NOW)).clock?.ms).toBe(10_000);
  });

  it('NIE gives an empty Answer with no token, and opens the steal window at once', () => {
    const no = sayNo(asking(), NOW + 2_000);

    expect(turnOf(no)).toMatchObject({
      step: 'stealing',
      position: 1,
      ask: 'no',
      answer: { title: '', artist: '', verdict: 'none', tokenGranted: false },
      stealWindow: { endsAt: NOW + 2_000 + STEAL_MS },
    });
    expect(turnOf(settleClock(no, NOW + 2_000)).clock).toBeNull();
    expect(tvView(no, NOW + 2_000).table!.turn).toMatchObject({
      ask: 'no',
      position: 1,
      steal: { remainingMs: STEAL_MS },
    });
  });

  it('NIE reveals at once when nobody can steal, and the host has no verdict to give', () => {
    const state = asking();
    const broke = { ...state, players: state.players.map((p) => (p.id === 'p1' ? { ...p, tokens: 0 } : p)) };
    const no = sayNo(broke, NOW);

    expect(turnOf(no)).toMatchObject({ step: 'revealed', outcome: 'right', answer: { verdict: 'none' } });
    expect(no.players.find(({ id }) => id === 'p2')?.tokens).toBe(2);
    expect(turnOf(settleClock(no, NOW)).clock?.name).toBe('autoAdvance');
  });

  it('runs out like NIE', () => {
    const state = asking();
    expect(finishClocks(state, NOW + ASK_MS - 1)).toBeNull();

    const done = playMove(state, { kind: 'clock-end' }, NOW + ASK_MS);
    expect(done.undo.at(-1)?.move).toBe('ask-no');
    expect(turnOf(done)).toMatchObject({
      step: 'stealing',
      position: 1,
      ask: 'no',
      answer: { title: '', artist: '', verdict: 'none' },
      stealWindow: { endsAt: NOW + ASK_MS + STEAL_MS },
    });
  });

  it('stops its clock while paused and runs the rest after the resume', () => {
    const paused = setPaused(asking(), true, NOW + 4_000);

    expect(turnOf(paused).clock).toMatchObject({ name: 'ask', endsAt: null, leftMs: 6_000 });
    expect(nextDeadline(paused)).toBeNull();
    expect(finishClocks(paused, NOW + 999_999)).toBeNull();
    expect(nextDeadline(setPaused(paused, false, NOW + 50_000))).toBe(NOW + 56_000);
  });

  it('refuses an answer from another player, outside the step, while paused and after the deadline', () => {
    expect(() => answerAsk(asking(), 'p1', true, NOW)).toThrow('not-your-turn');
    expect(() => answerAsk(placing(), 'p2', true, NOW)).toThrow('not-your-turn');
    const yes = settleClock(answerAsk(asking(), 'p2', true, NOW), NOW);
    expect(() => answerAsk(yes, 'p2', false, NOW)).toThrow('not-your-turn');
    expect(() => answerAsk(setPaused(asking(), true, NOW), 'p2', true, NOW)).toThrow('paused');
    expect(() => answerAsk(asking(), 'p2', true, NOW + ASK_MS)).toThrow('time-over');
  });

  it('takes an Answer sent in the step as TAK with the answer', () => {
    const answered = giveAnswer(asking(), 'p2', 1, { title: 'Song 3', artist: 'x' }, NOW);

    expect(turnOf(answered)).toMatchObject({ ask: 'yes', answer: { title: 'Song 3' } });
  });

  it('"Cofnij ruch" takes TAK and NIE back to the question with its full time', () => {
    const state = asking();
    const yes = playMove(state, { kind: 'ask', playerId: 'p2', knows: true }, NOW + 5_000);
    const no = sayNo(state, NOW + 5_000);

    for (const done of [yes, no]) {
      expect(done.undo.at(-1)).toMatchObject({ player: 'Ola' });
      const back = settleClock(undoLast(done, NOW + 60_000), NOW + 60_000);
      expect(turnOf(back)).toMatchObject({
        step: 'placing',
        ask: 'open',
        answer: null,
        clock: { name: 'ask', endsAt: NOW + 60_000 + ASK_MS },
      });
    }
  });
});
