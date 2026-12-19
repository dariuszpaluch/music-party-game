import { STEAL_MS } from '../../shared/game';
import { settleClock } from './clock';
import { joinLobby } from './lobby';
import { playMove } from './move';
import { setSettings } from './settings';
import { newGame, type Card, type GameState } from './state';
import { confirmSelection, select, start } from './turn';
import { undoLast } from './undo';

const AT = '2026-12-07T18:00:00.000Z';
const NOW = 1_000_000;
const ASK_MS = 10_000;
const ANSWER_MS = 20_000;
const SELECTION_MS = 60_000;
const AUTO_MS = 20_000;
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
const typing = (): GameState => settleClock(playMove(asking(), { kind: 'ask', playerId: 'p2', knows: true }, NOW), NOW);

const phoneless = (): GameState => {
  const state = placing();
  const offline = { ...state, players: state.players.map((p) => (p.id === 'p2' ? { ...p, phone: false } : p)) };

  return settleClock(confirmSelection(offline, 'p2', 1, NOW), NOW);
};

const answer = { title: 'Song 3', artist: 'x' };

describe('playMove: the Answer', () => {
  it('gives the Answer, opens the Steal window and adds one undo step for the player', () => {
    const before = typing();
    const after = playMove(before, { kind: 'answer', playerId: 'p2', position: 1, answer, by: 'player' }, NOW + 1_000);

    expect(turnOf(after)).toMatchObject({
      step: 'stealing',
      position: 1,
      answer: { title: 'Song 3', verdict: 'pending' },
      stealEndsAt: NOW + 1_000 + STEAL_MS,
    });
    expect(after.undo.length).toBe(before.undo.length + 1);
    expect(after.undo.at(-1)).toMatchObject({ move: 'answer', player: 'Ola' });
    expect(turnOf(undoLast(after, NOW + 2_000))).toMatchObject({ step: 'placing', answer: null });
  });

  it('reveals at once when nobody can steal', () => {
    const noWindow = setSettings(typing(), { times: { steal: 0 } });
    const after = playMove(noWindow, { kind: 'answer', playerId: 'p2', position: 1, answer, by: 'player' }, NOW);

    expect(turnOf(after).step).toBe('revealed');
  });

  it('refuses a player after the Answer step clock, but takes the Answer the host gives for a Phoneless player', () => {
    const afterClock = NOW + ANSWER_MS;
    const fromPhone = { kind: 'answer', playerId: 'p2', position: 1, answer, by: 'player' } as const;

    expect(() => playMove(typing(), fromPhone, afterClock)).toThrow('time-over');
    const byHost = playMove(phoneless(), { ...fromPhone, by: 'host' }, afterClock);
    expect(turnOf(byHost)).toMatchObject({ step: 'stealing', answer: { title: 'Song 3' } });
    expect(byHost.undo.at(-1)).toMatchObject({ move: 'answer', player: 'Ola' });
  });
});

describe('playMove: the Ask step', () => {
  it('TAK starts the Answer step and adds an "ask-yes" step', () => {
    const yes = playMove(asking(), { kind: 'ask', playerId: 'p2', knows: true }, NOW);

    expect(turnOf(yes)).toMatchObject({ step: 'placing', ask: 'yes', answer: null });
    expect(yes.undo.at(-1)).toMatchObject({ move: 'ask-yes', player: 'Ola' });
  });

  it('NIE gives an empty Answer with no verdict, opens the Steal window and adds an "ask-no" step', () => {
    const no = playMove(asking(), { kind: 'ask', playerId: 'p2', knows: false }, NOW + 2_000);

    expect(turnOf(no)).toMatchObject({
      step: 'stealing',
      ask: 'no',
      answer: { title: '', artist: '', verdict: 'none' },
      stealEndsAt: NOW + 2_000 + STEAL_MS,
    });
    expect(no.undo.at(-1)).toMatchObject({ move: 'ask-no', player: 'Ola' });
  });
});

describe('playMove: the end of a clock', () => {
  it('changes nothing before a deadline', () => {
    const state = asking();

    expect(playMove(state, { kind: 'clock-end' }, NOW + ASK_MS - 1)).toBe(state);
  });

  it('the Ask step clock gives up like NIE, as a step of the active player', () => {
    const done = playMove(asking(), { kind: 'clock-end' }, NOW + ASK_MS);

    expect(turnOf(done)).toMatchObject({
      step: 'stealing',
      ask: 'no',
      answer: { verdict: 'none' },
      stealEndsAt: NOW + ASK_MS + STEAL_MS,
    });
    expect(done.undo.at(-1)).toMatchObject({ move: 'ask-no', player: 'Ola' });
  });

  it('the Answer step clock gives an empty Answer and opens the Steal window', () => {
    const done = playMove(typing(), { kind: 'clock-end' }, NOW + ANSWER_MS);

    expect(turnOf(done)).toMatchObject({
      step: 'stealing',
      answer: { title: '', artist: '', verdict: 'pending' },
      stealEndsAt: NOW + ANSWER_MS + STEAL_MS,
    });
    expect(done.undo.at(-1)).toMatchObject({ move: 'answer', player: 'Ola' });
  });

  it('the Selection clock takes the Selection as the Confirmed selection with no undo step', () => {
    const selected = select(placing(), 'p2', 0, NOW);
    const done = playMove(selected, { kind: 'clock-end' }, NOW + SELECTION_MS);

    expect(turnOf(done)).toMatchObject({ position: 0, ask: 'open' });
    expect(done.undo).toEqual(selected.undo);
  });

  it('the auto-advance clock starts the next Turn as a step of no player', () => {
    const revealed = settleClock(playMove(placing(), { kind: 'clock-end' }, NOW + SELECTION_MS), NOW + SELECTION_MS);
    const done = playMove(revealed, { kind: 'clock-end' }, NOW + SELECTION_MS + AUTO_MS);

    expect(turnOf(done)).toMatchObject({ playerId: 'p1', step: 'placing' });
    expect(done.undo.at(-1)).toMatchObject({ move: 'next', player: null });
  });
});
