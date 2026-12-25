import { STEAL_MS, type GameError } from '../../shared/game';
import { card, lobby, refusal, runningGame, withPlayer, startedGame } from '../testing/gameFixtures';
import { settleGame } from './clock';
import { playMove, STALE_TURN, type MoveInput } from './move';
import { removePlayer } from './removal';
import { setSettings } from './settings';
import { newGame, type GameState, type PlayingGame } from './state';
import { confirmSelection, select } from './turn';
import { undoLast } from './undo';

const NOW = 1_000_000;
const ASK_MS = 10_000;
const ANSWER_MS = 20_000;
const SELECTION_MS = 60_000;
const AUTO_MS = 20_000;

const placing = (): PlayingGame => {
  const cards = [card(1, 1980), card(2, 1970), card(3, 1990), card(4, 1960), card(5, 2000)];

  return settleGame(runningGame(lobby('Kasia', 'Ola'), cards), NOW);
};

const turnOf = (state: GameState) => startedGame(state).table.turn;
const asking = (): GameState => settleGame(confirmSelection(placing(), 'p2', 1, NOW), NOW);
const typing = (): GameState => settleGame(playMove(asking(), { kind: 'ask', playerId: 'p2', knows: true }, NOW), NOW);

const placingPhoneless = (): PlayingGame => withPlayer(placing(), 'p2', { phone: false });
const phoneless = (): GameState => settleGame(confirmSelection(placingPhoneless(), 'p2', 1, NOW), NOW);

const answer = { title: 'Song 3', artist: 'Artist 3' };

const wrong = { title: 'nope', artist: 'nope' };
const windowOpen = (): GameState =>
  settleGame(
    playMove(typing(), { kind: 'answer', playerId: 'p2', position: 1, answer: wrong, by: 'player' }, NOW),
    NOW,
  );

const phonelessWindow = (): GameState => {
  const state = phoneless();
  const opened = playMove(
    state,
    { kind: 'answer', position: 1, answer: wrong, by: 'host', turnId: turnOf(state).id },
    NOW,
  );

  return withPlayer(settleGame(opened, NOW), 'p1', { phone: false });
};

const phonelessThief = (): GameState => {
  const state = phonelessWindow();

  return playMove(state, { kind: 'claim-steal', playerId: 'p1', by: 'host', turnId: turnOf(state).id }, NOW);
};

const revealed = (): GameState => settleGame(playMove(windowOpen(), { kind: 'pass', playerId: 'p1' }, NOW), NOW);

describe('playMove: the Answer', () => {
  it('gives the Answer, opens the Steal window and adds one undo step for the player', () => {
    const before = typing();
    const after = playMove(before, { kind: 'answer', playerId: 'p2', position: 1, answer, by: 'player' }, NOW + 1_000);

    expect(turnOf(after)).toMatchObject({
      step: 'stealing',
      position: 1,
      answer: { title: 'Song 3', verdict: 'pending' },
      stealWindow: { endsAt: NOW + 1_000 + STEAL_MS },
    });
    expect(after.undo.slice(0, -1)).toEqual(before.undo);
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
    const host = phoneless();
    const byHost = playMove(
      host,
      { kind: 'answer', position: 1, answer, by: 'host', turnId: turnOf(host).id },
      afterClock,
    );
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
      stealWindow: { endsAt: NOW + 2_000 + STEAL_MS },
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
      stealWindow: { endsAt: NOW + ASK_MS + STEAL_MS },
    });
    expect(done.undo.at(-1)).toMatchObject({ move: 'ask-no', player: 'Ola' });
  });

  it('the Answer step clock gives an empty Answer and opens the Steal window', () => {
    const done = playMove(typing(), { kind: 'clock-end' }, NOW + ANSWER_MS);

    expect(turnOf(done)).toMatchObject({
      step: 'stealing',
      answer: { title: '', artist: '', verdict: 'pending' },
      stealWindow: { endsAt: NOW + ANSWER_MS + STEAL_MS },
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
    const revealed = settleGame(playMove(placing(), { kind: 'clock-end' }, NOW + SELECTION_MS), NOW + SELECTION_MS);
    const done = playMove(revealed, { kind: 'clock-end' }, NOW + SELECTION_MS + AUTO_MS);

    expect(turnOf(done)).toMatchObject({ playerId: 'p1', step: 'placing' });
    expect(done.undo.at(-1)).toMatchObject({ move: 'next', player: null });
  });
});

type TurnRow = { state: () => GameState; move: (turnId: string) => MoveInput };

const NAMING_TURN: Record<keyof typeof STALE_TURN, TurnRow> = {
  confirm: { state: placingPhoneless, move: (turnId) => ({ kind: 'confirm', position: 1, by: 'host', turnId }) },
  answer: { state: phoneless, move: (turnId) => ({ kind: 'answer', position: 1, answer, by: 'host', turnId }) },
  'claim-steal': {
    state: phonelessWindow,
    move: (turnId) => ({ kind: 'claim-steal', playerId: 'p1', by: 'host', turnId }),
  },
  steal: {
    state: phonelessThief,
    move: (turnId) => ({ kind: 'steal', playerId: 'p1', position: 0, by: 'host', turnId }),
  },
  reveal: { state: phonelessWindow, move: (turnId) => ({ kind: 'reveal', turnId }) },
  'omit-song': { state: placing, move: (turnId) => ({ kind: 'omit-song', turnId }) },
  'repeat-turn': { state: placing, move: (turnId) => ({ kind: 'repeat-turn', turnId }) },
  verdict: { state: revealed, move: (turnId) => ({ kind: 'verdict', accepted: true, turnId }) },
  next: { state: revealed, move: (turnId) => ({ kind: 'next', turnId }) },
  'stop-auto-advance': { state: revealed, move: (turnId) => ({ kind: 'stop-auto-advance', turnId }) },
};

describe('playMove: a Trade in the Steal window', () => {
  const tradeOf = (tokens: number, phone = true) => {
    const before = withPlayer(windowOpen(), 'p1', { tokens, phone });

    return {
      before,
      after: settleGame(playMove(before, { kind: 'trade', playerId: 'p1', by: phone ? 'player' : 'host' }, NOW), NOW),
    };
  };

  it.each([
    ['a player with a phone', true],
    ['a Phoneless player', false],
  ])('ends the window when %s pays with the last Token, and one undo takes both back', (_who, phone) => {
    const { before, after } = tradeOf(3, phone);

    expect(turnOf(after).step).toBe('revealed');
    expect(after.undo.slice(0, -1)).toEqual(before.undo);
    expect(after.undo.at(-1)).toMatchObject({
      move: 'trade',
      player: 'Kasia',
    });

    const back = undoLast(after, NOW + 1_000);
    expect(turnOf(back)).toMatchObject({
      step: 'stealing',
      stealWindow: { endsAt: NOW + 1_000 + STEAL_MS },
    });
    expect(back.players).toEqual(before.players);
    expect(back.table!.deck).toEqual(before.table!.deck);
  });

  it('keeps the window open when the player can still pay for a Steal', () => {
    expect(turnOf(tradeOf(4).after).step).toBe('stealing');
  });
});

describe('playMove: a host click that names a Turn', () => {
  const rows = Object.entries(NAMING_TURN).map(([kind, row]) => ({
    kind,
    ...row,
    stale: STALE_TURN[kind as keyof typeof STALE_TURN],
  }));

  it.each(rows)('$kind plays on the Turn it names', ({ state, move }) => {
    const before = state();

    expect(playMove(before, move(turnOf(before).id), NOW)).not.toBe(before);
  });

  it.each(rows)('$kind with the id of another Turn: $stale', ({ state, move, stale }) => {
    const before = state();
    const play = () => playMove(before, move('old-turn'), NOW);

    if (stale === 'ignore') {
      expect(play()).toBe(before);
    } else {
      expect(play).toThrow('stale-turn');
    }
  });

  it('ignores a stale "Następny" or "Zatrzymaj" when no game runs, and refuses the others as not-playing', () => {
    const lobby = newGame();

    rows.forEach(({ move, stale }) => {
      const play = () => playMove(lobby, move('old-turn'), NOW);

      if (stale === 'ignore') {
        expect(play()).toBe(lobby);
      } else {
        expect(play).toThrow('not-playing');
      }
    });
  });

  it('refuses a host Trade for a player with a phone as has-phone, also when no game runs', () => {
    const trade: MoveInput = { kind: 'trade', playerId: 'p1', by: 'host' };

    expect(() => playMove(lobby('Kasia'), trade, NOW)).toThrow('has-phone');
    expect(() => playMove(withPlayer(lobby('Kasia'), 'p1', { phone: false }), trade, NOW)).toThrow('not-playing');
  });

  it('refuses a Verdict that comes after "Następny" with stale-turn, also before the next Reveal', () => {
    expect(() => playMove(placing(), { kind: 'verdict', accepted: true, turnId: 'old-turn' }, NOW)).toThrow(
      'stale-turn',
    );
  });

  it('"Następny" with no turnId acts on the current Turn', () => {
    expect(turnOf(playMove(revealed(), { kind: 'next' }, NOW)).playerId).toBe('p1');
  });

  it('refuses a host Move for a player with a phone', () => {
    const state = windowOpen();
    const turnId = turnOf(state).id;

    expect(() => playMove(state, { kind: 'claim-steal', playerId: 'p1', by: 'host', turnId }, NOW)).toThrow(
      'has-phone',
    );
    const answering = typing();
    const onTurn = turnOf(answering).id;
    expect(() => playMove(answering, { kind: 'answer', position: 1, answer, by: 'host', turnId: onTurn }, NOW)).toThrow(
      'has-phone',
    );
    expect(() => playMove(placing(), { kind: 'trade', playerId: 'p1', by: 'host' }, NOW)).toThrow('has-phone');
    const selecting = placing();
    const selectingTurn = turnOf(selecting).id;
    expect(() => playMove(selecting, { kind: 'confirm', position: 0, by: 'host', turnId: selectingTurn }, NOW)).toThrow(
      'has-phone',
    );
  });
});

describe('playMove: a Position between two Cards of the same year', () => {
  const sameYear = { timeline: [card(11, 1990), card(12, 1990)] };

  it('is refused when the host confirms it for a Phoneless player', () => {
    const state = withPlayer(placingPhoneless(), 'p2', sameYear);
    const confirm = (position: number) =>
      playMove(state, { kind: 'confirm', position, by: 'host', turnId: turnOf(state).id }, NOW);

    expect(() => confirm(1)).toThrow('bad-position');
    expect(turnOf(confirm(2)).position).toBe(2);
  });

  it('is refused when the host steals with it for a Phoneless player', () => {
    const state = withPlayer(phonelessThief(), 'p2', sameYear);
    const confirmSteal = (position: number) =>
      playMove(state, { kind: 'steal', playerId: 'p1', position, by: 'host', turnId: turnOf(state).id }, NOW);

    expect(() => confirmSteal(1)).toThrow('bad-position');
    expect(turnOf(confirmSteal(2))).toMatchObject({ steals: [{ playerId: 'p1', position: 2 }] });
  });
});

describe('playMove: a player who was removed just before the Move', () => {
  const alone = (): PlayingGame => settleGame(runningGame(lobby('Ola'), [card(1, 1980), card(2, 1970)]), NOW);
  const aloneAsking = (): GameState => confirmSelection(alone(), 'p1', 1, NOW);

  /** Tomek, a Phoneless player with a Token, keeps the window open after the removal. */
  const windowOfThree = (): GameState => {
    const players = withPlayer(lobby('Kasia', 'Ola', 'Tomek'), 'p3', { phone: false });
    const started = runningGame(players, [card(1, 1980), card(2, 1970), card(3, 1990), card(4, 1960), card(5, 2000)]);

    return playMove(started, { kind: 'answer', playerId: 'p2', position: 1, answer: wrong, by: 'player' }, NOW);
  };

  const thiefSelects = (): GameState =>
    playMove(windowOfThree(), { kind: 'claim-steal', playerId: 'p1', by: 'player' }, NOW);

  it.each<[string, () => GameState, MoveInput & { playerId: string }, GameError]>([
    ['select', placing, { kind: 'select', playerId: 'p2', position: 0 }, 'not-your-turn'],
    ['confirm', placing, { kind: 'confirm', playerId: 'p2', position: 0, by: 'player' }, 'not-your-turn'],
    ['ask', asking, { kind: 'ask', playerId: 'p2', knows: true }, 'not-your-turn'],
    ['answer', typing, { kind: 'answer', playerId: 'p2', position: 0, answer, by: 'player' }, 'not-your-turn'],
    ['skip', placing, { kind: 'skip', playerId: 'p2' }, 'not-your-turn'],
    ['trade', placing, { kind: 'trade', playerId: 'p1', by: 'player' }, 'no-player'],
    ['claim-steal', windowOfThree, { kind: 'claim-steal', playerId: 'p1', by: 'player' }, 'no-player'],
    ['pass', windowOfThree, { kind: 'pass', playerId: 'p1' }, 'no-player'],
    ['steal', thiefSelects, { kind: 'steal', playerId: 'p1', position: 0, by: 'player' }, 'no-player'],
    ['select of the last player', alone, { kind: 'select', playerId: 'p1', position: 0 }, 'not-your-turn'],
    [
      'confirm of the last player',
      alone,
      { kind: 'confirm', playerId: 'p1', position: 0, by: 'player' },
      'not-your-turn',
    ],
    ['ask of the last player', aloneAsking, { kind: 'ask', playerId: 'p1', knows: true }, 'not-your-turn'],
    [
      'answer of the last player',
      aloneAsking,
      { kind: 'answer', playerId: 'p1', position: 0, answer, by: 'player' },
      'not-your-turn',
    ],
    ['skip of the last player', alone, { kind: 'skip', playerId: 'p1' }, 'not-your-turn'],
    ['trade of the last player', alone, { kind: 'trade', playerId: 'p1', by: 'player' }, 'no-player'],
  ])('refuses %s', (_name, before, move, code) => {
    const removed = removePlayer(before(), move.playerId);

    expect(refusal(() => playMove(removed, move, NOW))).toBe(code);
  });
});

describe('playMove: the undo step of each Move', () => {
  const turnIdOf = (state: GameState) => turnOf(state).id;
  const rich = (): GameState => withPlayer(placing(), 'p1', { tokens: 3 });
  const rows: {
    name: string;
    state: () => GameState;
    move: (state: GameState) => MoveInput;
    undo: string | null;
    player?: string | null;
  }[] = [
    { name: 'select', state: placing, move: () => ({ kind: 'select', playerId: 'p2', position: 0 }), undo: null },
    {
      name: 'confirm',
      state: placing,
      move: () => ({ kind: 'confirm', playerId: 'p2', position: 0, by: 'player' }),
      undo: null,
    },
    {
      name: 'claim-steal',
      state: windowOpen,
      move: () => ({ kind: 'claim-steal', playerId: 'p1', by: 'player' }),
      undo: 'steal',
      player: 'Kasia',
    },
    {
      name: 'steal',
      state: phonelessThief,
      move: (s) => ({ kind: 'steal', playerId: 'p1', position: 0, by: 'host', turnId: turnIdOf(s) }),
      undo: 'steal',
      player: 'Kasia',
    },
    { name: 'pass', state: windowOpen, move: () => ({ kind: 'pass', playerId: 'p1' }), undo: 'pass', player: 'Kasia' },
    { name: 'skip', state: placing, move: () => ({ kind: 'skip', playerId: 'p2' }), undo: 'skip', player: 'Ola' },
    {
      name: 'trade',
      state: rich,
      move: () => ({ kind: 'trade', playerId: 'p1', by: 'player' }),
      undo: 'trade',
      player: 'Kasia',
    },
    {
      name: 'reveal',
      state: phonelessWindow,
      move: (s) => ({ kind: 'reveal', turnId: turnIdOf(s) }),
      undo: 'reveal',
      player: null,
    },
    {
      name: 'verdict',
      state: revealed,
      move: (s) => ({ kind: 'verdict', accepted: false, turnId: turnIdOf(s) }),
      undo: 'verdict',
      player: 'Ola',
    },
    { name: 'next', state: revealed, move: (s) => ({ kind: 'next', turnId: turnIdOf(s) }), undo: 'next', player: null },
    {
      name: 'stop-auto-advance',
      state: revealed,
      move: (s) => ({ kind: 'stop-auto-advance', turnId: turnIdOf(s) }),
      undo: null,
    },
    {
      name: 'omit-song',
      state: placing,
      move: (s) => ({ kind: 'omit-song', turnId: turnIdOf(s) }),
      undo: 'omit-song',
      player: null,
    },
    {
      name: 'repeat-turn',
      state: placing,
      move: (s) => ({ kind: 'repeat-turn', turnId: turnIdOf(s) }),
      undo: 'repeat-turn',
      player: null,
    },
  ];

  it.each(rows)('$name adds the undo step $undo', ({ state, move, undo, player }) => {
    const before = state();
    const after = playMove(before, move(before), NOW);

    if (undo === null) {
      expect(after.undo).toEqual(before.undo);

      return;
    }

    expect(after.undo.slice(0, -1)).toEqual(before.undo);
    expect(after.undo.at(-1)).toMatchObject({ move: undo, player });
    expect(undoLast(after, NOW).table?.turn.id).toBe(before.table?.turn.id);
  });

  it('a pass of the last player who can steal reveals in the same undo step', () => {
    const before = windowOpen();
    const after = settleGame(playMove(before, { kind: 'pass', playerId: 'p1' }, NOW), NOW);

    expect(turnOf(after).step).toBe('revealed');
    expect(after.undo.slice(0, -1)).toEqual(before.undo);
  });
});
