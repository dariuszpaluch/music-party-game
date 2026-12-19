import type { PublicPlayer, RevealView, StealWindow, TableView, TurnView } from '../../shared/game';
import { canTrade, gameScreen, type GameView } from './gameScreen';

const player = (id: string, tokens = 2): PublicPlayer => ({
  id,
  name: id,
  color: '#33c0e4',
  avatar: 'avatar-1',
  phone: true,
  tokens,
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

const view = (turn: TurnView, tokens = 2, table: Partial<TableView> = {}): GameView => {
  const me = player('Ola', tokens);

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
      expect(gameScreen(view(turn, 3, { paused: true }), 'trade')).toBe('paused');
    }

    expect(gameScreen(view(ANSWER_STEP, 3, { paused: false }), 'trade')).toBe('exch');
  });

  it('is exch while I ask to trade on another turn with 3 tokens, also in the steal window', () => {
    expect(gameScreen(view(SELECTING, 3), 'trade')).toBe('exch');
    expect(gameScreen(view(STEALING, 3), 'trade')).toBe('exch');
    expect(gameScreen(view(REVEALED, 3), 'trade')).toBe('exch');
  });

  it('drops the trade question when the trade is not possible any more', () => {
    expect(gameScreen(view(SELECTING, 2), 'trade')).toBe('wait');
    expect(gameScreen(view({ ...STEALING, playerId: 'Ola' }, 3), 'trade')).toBe('ownsteal');
    expect(gameScreen(view(MY_TURN, 3), 'trade')).toBe('selection');
  });

  it('is selection on my Selection, and skip while I ask to skip the song', () => {
    expect(gameScreen(view(MY_TURN))).toBe('selection');
    expect(gameScreen(view(MY_TURN), 'skip')).toBe('skip');
  });

  it('drops the skip question without a token, in the Answer step and during a pause', () => {
    expect(gameScreen(view(MY_TURN, 0), 'skip')).toBe('selection');
    expect(gameScreen(view({ ...MY_TURN, confirmedSelection: 1 }), 'skip')).toBe('say');
    expect(gameScreen(view(MY_TURN, 2, { paused: true }), 'skip')).toBe('paused');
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
    expect(gameScreen(view(STEALING))).toBe('steal');
    expect(gameScreen(view(STEALING, 0))).toBe('steal');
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
      expect(gameScreen(view(turn, 2, { paused: true }))).toBe('paused');
    }
  });
});

describe('canTrade', () => {
  it('is true only on another turn, also in the steal window, from 3 tokens and not paused', () => {
    expect(canTrade(view(SELECTING, 3))).toBe(true);
    expect(canTrade(view(ANSWER_STEP, 3))).toBe(true);
    expect(canTrade(view(REVEALED, 3))).toBe(true);
    expect(canTrade(view(SELECTING, 2))).toBe(false);
    expect(canTrade(view(STEALING, 3))).toBe(true);
    expect(canTrade(view(MY_TURN, 3))).toBe(false);
    expect(canTrade(view({ ...STEALING, playerId: 'Ola' }, 3))).toBe(false);
    expect(canTrade(view(SELECTING, 3, { paused: true }))).toBe(false);
  });
});
