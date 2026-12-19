import type { PublicPlayer, RevealView, Spends, StealWindow, TableView, TurnView } from '../../shared/game';
import { gameScreen, type GameView } from './gameScreen';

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

    expect(gameScreen(view(ANSWER_STEP, TRADE, { paused: false }), 'trade')).toBe('exch');
  });

  it('is exch while I ask to trade and the view allows it, on any turn and in any step', () => {
    for (const turn of [
      SELECTING,
      STEALING,
      REVEALED,
      MY_TURN,
      { ...MY_TURN, confirmedSelection: 1, ask: 'open' as const },
    ]) {
      expect(gameScreen(view(turn, TRADE), 'trade')).toBe('exch');
    }
  });

  it('drops the trade question when the view does not allow the trade any more', () => {
    expect(gameScreen(view(SELECTING), 'trade')).toBe('wait');
    expect(gameScreen(view({ ...STEALING, playerId: 'Ola' }), 'trade')).toBe('ownsteal');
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

    it('is swin when my steal won and sbad when I stole and lost', () => {
      expect(gameScreen(revealed({ stolenBy: 'Ola', steals: [MINE_STEAL] }))).toBe('swin');
      expect(gameScreen(revealed({ stolenBy: null, steals: [MINE_STEAL] }))).toBe('sbad');
      expect(gameScreen(revealed({ outcome: 'right', stolenBy: null, steals: [MINE_STEAL] }))).toBe('sbad');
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
    ).toBe('osteal');
  });

  it('is thiefSelection while I select as the thief, and sdone once my Confirmed selection is sent or the time ran out', () => {
    expect(gameScreen(view(thief('Ola', true)))).toBe('thiefSelection');
    expect(gameScreen(view(thief('Ola', false)))).toBe('sdone');
  });

  it('is osteal while someone else is the thief, in any state of their Selection', () => {
    expect(gameScreen(view(thief('Tomek', true)))).toBe('osteal');
    expect(gameScreen(view(thief('Tomek', false)))).toBe('osteal');
  });

  it('is ownsteal on the active phone while nobody steals, and osteal once someone does', () => {
    expect(gameScreen(view({ ...STEALING, playerId: 'Ola' }))).toBe('ownsteal');
    expect(gameScreen(view({ ...thief('Tomek', true), playerId: 'Ola' }))).toBe('osteal');
  });

  it('is paused in every steal state while the host paused the game', () => {
    for (const turn of [STEALING, thief('Ola', true), thief('Tomek', true), { ...STEALING, playerId: 'Ola' }]) {
      expect(gameScreen(view(turn, {}, { paused: true }))).toBe('paused');
    }
  });
});
