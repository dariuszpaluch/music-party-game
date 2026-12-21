import {
  DEFAULT_SETTINGS,
  type PublicPlayer,
  type RevealView,
  type Spends,
  type StealWindow,
  type TableView,
  type TurnView,
} from '../../shared/game';
import { gameScreen as screenOf, type GameView } from './gameScreen';

const gameScreen = (...args: Parameters<typeof screenOf>) => screenOf(...args)?.kind;

const player = (id: string): PublicPlayer => ({
  id,
  name: id,
  color: '#33c0e4',
  avatar: 'avatar-1',
  phone: true,
  tokens: 2,
  timeline: [{ year: 1990, title: 'T', artist: 'A' }],
  stats: { steals: 0, right: 0 },
});
const SELECTING: TurnView = {
  playerId: 'Kasia',
  cardKey: 'card-1',
  step: 'placing',
  position: null,
  confirmedSelection: null,
  selection: null,
  steal: null,
  clock: { name: 'selection', remainingMs: 42_000, frozen: false, durationMs: 60_000 },
  ask: null,
  reveal: null,
};
const ANSWER_STEP: TurnView = {
  ...SELECTING,
  confirmedSelection: 1,
  clock: { name: 'answerStep', remainingMs: 8_000, frozen: false, durationMs: 10_000 },
};
const WINDOW: StealWindow = {
  remainingMs: 8_000,
  frozen: false,
  durationMs: 10_000,
  confirmedSelections: [],
  thief: null,
  passed: [],
};
const STEALING: TurnView = { ...SELECTING, step: 'stealing', position: 1, clock: null, steal: WINDOW };
const REVEAL: RevealView = {
  turnId: 'x',
  card: { title: 'Baśka', artist: 'Wilki', year: 1992 },
  cover: null,
  outcome: 'wrong',
  answer: null,
  steals: [],
  stolenBy: null,
};
const REVEALED: TurnView = { ...STEALING, step: 'revealed', steal: null, reveal: REVEAL };

const NO_SPENDS: Spends = { canSkipSong: false, canTrade: false, canSteal: false };
const TRADE = { canTrade: true };

const view = (turn: TurnView, spends: Partial<Spends> = {}, table: Partial<TableView> = {}): GameView => {
  const me = { ...player('Ola'), ...NO_SPENDS, ...spends };

  return {
    phase: 'playing',
    answerMode: 'voice',
    answerMs: 10_000,
    me,
    players: [player('Kasia'), me],
    standings: null,
    selection: null,
    phoneHost: null,
    table: {
      paused: false,
      turnSkip: [],
      round: 1,
      target: 10,
      order: ['Kasia', 'Ola'],
      collections: [],
      turn,
      trade: null,
      lastRound: false,
      tieBreak: null,
      ...table,
    },
  };
};

const MY_TURN: TurnView = { ...SELECTING, playerId: 'Ola' };

describe('gameScreen', () => {
  it('is wait while another player selects a position or gives the title', () => {
    expect(gameScreen(view(SELECTING))).toBe('wait');
    expect(gameScreen(view(ANSWER_STEP))).toBe('wait');
  });

  it('is paused while the host paused the game, on any turn, and the same screen comes back after the resume', () => {
    for (const turn of [SELECTING, MY_TURN, STEALING, REVEALED]) {
      expect(gameScreen(view(turn, TRADE, { paused: true }), 'trade')).toBe('paused');
    }

    expect(gameScreen(view(ANSWER_STEP, TRADE, { paused: false }), 'trade')).toBe('trade');
  });

  it('is trade while I ask to trade and the view allows it, on any turn and in any step', () => {
    for (const turn of [
      SELECTING,
      STEALING,
      REVEALED,
      MY_TURN,
      { ...MY_TURN, confirmedSelection: 1, ask: 'open' as const },
    ]) {
      expect(gameScreen(view(turn, TRADE), 'trade')).toBe('trade');
    }
  });

  it('drops the trade question when the view does not allow the trade any more', () => {
    expect(gameScreen(view(SELECTING), 'trade')).toBe('wait');
    expect(gameScreen(view({ ...STEALING, playerId: 'Ola' }), 'trade')).toBe('ownSteal');
    expect(gameScreen(view(MY_TURN), 'trade')).toBe('selection');
  });

  it('is selection on my Selection, and skip while I ask to skip the song', () => {
    expect(gameScreen(view(MY_TURN))).toBe('selection');
    expect(gameScreen(view(MY_TURN, { canSkipSong: true }), 'skip')).toBe('skip');
  });

  it('drops the skip question when the view does not allow it, in the Answer step and during a pause', () => {
    expect(gameScreen(view(MY_TURN), 'skip')).toBe('selection');
    expect(gameScreen(view({ ...MY_TURN, confirmedSelection: 1 }, { canSkipSong: true }), 'skip')).toBe('say');
    expect(gameScreen(view(MY_TURN, { canSkipSong: true }, { paused: true }), 'skip')).toBe('paused');
  });

  it('is ask while my confirmed position waits for "Znasz tytuł i wykonawcę?", with no skip question', () => {
    const asking: TurnView = { ...MY_TURN, confirmedSelection: 1, ask: 'open' };
    expect(gameScreen(view(asking))).toBe('ask');
    expect(gameScreen(view(asking), 'skip')).toBe('ask');
    expect(gameScreen(view({ ...asking, ask: 'yes' }))).toBe('say');
    expect(gameScreen(view({ ...SELECTING, confirmedSelection: 1, ask: 'open' }))).toBe('wait');
  });

  it('is say in the Answer step when the host chose voice, and type when the host chose typing', () => {
    const answerStep: TurnView = { ...MY_TURN, confirmedSelection: 1, ask: 'yes' };
    expect(gameScreen({ ...view(answerStep), answerMode: 'voice' })).toBe('say');
    expect(gameScreen({ ...view(answerStep), answerMode: 'type' })).toBe('type');
  });

  describe('after the reveal', () => {
    const revealed = (reveal: Partial<RevealView>, playerId = 'Kasia'): GameView =>
      view({ ...REVEALED, playerId, reveal: { ...REVEAL, ...reveal } });
    const MINE_STEAL = { playerId: 'Ola', position: 0 };
    const OTHER_STEAL = { playerId: 'Kasia', position: 0 };

    it('is good when I was right and bad on every other outcome of my turn', () => {
      expect(gameScreen(revealed({ outcome: 'right' }, 'Ola'))).toBe('good');

      for (const outcome of ['wrong', 'timeout', 'ended'] as const) {
        expect(gameScreen(revealed({ outcome }, 'Ola'))).toBe('bad');
      }
    });

    it('is bad on my turn when another player stole the card', () => {
      expect(gameScreen(revealed({ stolenBy: 'Kasia', steals: [OTHER_STEAL] }, 'Ola'))).toBe('bad');
    });

    it('is stealWon when my steal won and stealLost when I stole and lost', () => {
      expect(gameScreen(revealed({ stolenBy: 'Ola', steals: [MINE_STEAL] }))).toBe('stealWon');
      expect(gameScreen(revealed({ stolenBy: null, steals: [MINE_STEAL] }))).toBe('stealLost');
      expect(gameScreen(revealed({ outcome: 'right', stolenBy: null, steals: [MINE_STEAL] }))).toBe('stealLost');
    });

    it('is verdict for the Phone host while the Verdict is open, in any Turn, also mine', () => {
      const open = {
        answer: { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false },
      } as const;
      const asPhoneHost = (gameView: GameView): GameView => ({
        ...gameView,
        phoneHost: { turnId: null, undo: null, next: null, settings: DEFAULT_SETTINGS },
      });

      expect(gameScreen(asPhoneHost(revealed(open)))).toBe('verdict');
      expect(gameScreen(asPhoneHost(revealed({ ...open, outcome: 'right' }, 'Ola')))).toBe('verdict');
      expect(gameScreen(revealed(open))).toBe('reveal');
      expect(gameScreen(asPhoneHost(revealed({ answer: { ...open.answer, verdict: 'none' } })))).toBe('reveal');
      expect(gameScreen(asPhoneHost(revealed({})))).toBe('reveal');
    });

    it('is reveal for a player who did not steal, also when someone else stole', () => {
      expect(gameScreen(revealed({}))).toBe('reveal');
      expect(gameScreen(revealed({ stolenBy: 'Tomek', steals: [{ playerId: 'Tomek', position: 0 }] }))).toBe('reveal');
    });
  });
});

describe('gameScreen in the steal window', () => {
  const thief = (playerId: string, selecting: boolean): TurnView => ({
    ...STEALING,
    steal: { ...WINDOW, thief: { playerId, selecting } },
  });

  it('is steal while the window is open and nobody steals yet, with or without a token', () => {
    expect(gameScreen(view(STEALING, { canSteal: true }))).toBe('steal');
    expect(gameScreen(view(STEALING))).toBe('steal');
  });

  it('is passed after my "Nie kradnę", until someone steals', () => {
    const passed = { ...STEALING, steal: { ...WINDOW, passed: ['Ola'] } };

    expect(gameScreen(view(passed))).toBe('passed');
    expect(gameScreen(view({ ...STEALING, steal: { ...WINDOW, passed: ['Tomek'] } }))).toBe('steal');
    expect(
      gameScreen(view({ ...passed, steal: { ...passed.steal, thief: { playerId: 'Tomek', selecting: true } } })),
    ).toBe('otherThief');
  });

  it('is thiefSelection while I select as the thief, and stealDone once my Confirmed selection is sent or the time ran out', () => {
    expect(gameScreen(view(thief('Ola', true)))).toBe('thiefSelection');
    expect(gameScreen(view(thief('Ola', false)))).toBe('stealDone');
  });

  it('is otherThief while someone else is the thief, in any state of their Selection', () => {
    expect(gameScreen(view(thief('Tomek', true)))).toBe('otherThief');
    expect(gameScreen(view(thief('Tomek', false)))).toBe('otherThief');
  });

  it('is ownSteal on the active phone while nobody steals, and otherThief once someone does', () => {
    expect(gameScreen(view({ ...STEALING, playerId: 'Ola' }))).toBe('ownSteal');
    expect(gameScreen(view({ ...thief('Tomek', true), playerId: 'Ola' }))).toBe('otherThief');
  });

  it('is paused in every steal state while the host paused the game', () => {
    for (const turn of [STEALING, thief('Ola', true), thief('Tomek', true), { ...STEALING, playerId: 'Ola' }]) {
      expect(gameScreen(view(turn, {}, { paused: true }))).toBe('paused');
    }
  });
});

describe('gameScreen data', () => {
  const kasia = player('Kasia');

  it('gives the Confirmed selection, the key of the Card and the clock to the Answer step, so the screen needs no check of the view', () => {
    expect(screenOf(view({ ...MY_TURN, confirmedSelection: 2, ask: 'yes', clock: ANSWER_STEP.clock }))).toEqual({
      kind: 'say',
      position: 2,
      cardKey: 'card-1',
      clock: ANSWER_STEP.clock,
    });
  });

  it('gives the clock to my Selection and to the Ask step', () => {
    expect(screenOf(view(MY_TURN))).toEqual({ kind: 'selection', clock: SELECTING.clock });
    expect(screenOf(view({ ...MY_TURN, confirmedSelection: 1, ask: 'open', clock: null }))).toEqual({
      kind: 'ask',
      clock: null,
    });
  });

  it('gives the active player to the wait screen, and nothing when the view has no such player', () => {
    expect(screenOf(view(SELECTING))).toEqual({ kind: 'wait', active: kasia });
    expect(screenOf(view({ ...SELECTING, playerId: 'Nobody' }))).toBeNull();
  });

  it("gives the active player's Confirmed selection and the window to the steal screens", () => {
    expect(screenOf(view(STEALING))).toEqual({
      kind: 'steal',
      active: kasia,
      steal: WINDOW,
      activeConfirmedSelection: 1,
    });
    expect(screenOf(view({ ...STEALING, playerId: 'Ola' }))).toEqual({ kind: 'ownSteal', confirmedSelection: 1 });

    const thief = { ...WINDOW, thief: { playerId: 'Ola', selecting: true } };
    const thiefClock = { name: 'thiefSelection' as const, remainingMs: 9_000, frozen: false, durationMs: 10_000 };
    expect(screenOf(view({ ...STEALING, steal: thief, clock: thiefClock }))).toEqual({
      kind: 'thiefSelection',
      active: kasia,
      steal: thief,
      activeConfirmedSelection: 1,
      clock: thiefClock,
    });
  });

  it('gives my own Confirmed selection to stealDone, or null when my time ran out', () => {
    const done = (confirmedSelections: StealWindow['confirmedSelections']) =>
      screenOf(
        view({ ...STEALING, steal: { ...WINDOW, thief: { playerId: 'Ola', selecting: false }, confirmedSelections } }),
      );

    expect(done([{ playerId: 'Ola', position: 3 }])).toEqual({
      kind: 'stealDone',
      active: kasia,
      confirmedSelection: 3,
    });
    expect(done([])).toEqual({ kind: 'stealDone', active: kasia, confirmedSelection: null });
  });

  it('gives the Thief to otherThief, also when the Thief is not in the view', () => {
    const steal = (playerId: string): StealWindow => ({ ...WINDOW, thief: { playerId, selecting: true } });

    expect(screenOf(view({ ...STEALING, steal: steal('Kasia'), playerId: 'Ola' }))).toEqual({
      kind: 'otherThief',
      steal: steal('Kasia'),
      thief: kasia,
    });
    expect(screenOf(view({ ...STEALING, steal: steal('Tomek') }))).toMatchObject({
      kind: 'otherThief',
      thief: undefined,
    });
  });

  it('gives the reveal and the active player to the result screens; on my turn I am the active player', () => {
    const revealed = view({ ...REVEALED, playerId: 'Ola' });

    expect(screenOf(revealed)).toEqual({ kind: 'bad', reveal: REVEAL, active: revealed.me });
    expect(screenOf(view(REVEALED))).toEqual({ kind: 'reveal', reveal: REVEAL, active: kasia });
  });
});
