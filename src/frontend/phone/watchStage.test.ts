import type { RevealView, StealWindow, TurnView } from '../../shared/game';
import { watchStage } from './watchStage';

const ME = 'me';
const PLACING: TurnView = {
  playerId: 'kasia',
  step: 'placing',
  position: null,
  confirmedSelection: null,
  selection: null,
  steal: null,
  clock: {
    name: 'selection',
    remainingMs: 42_000,
    frozen: false,
    durationMs: 60_000,
  },
  ask: null,
  reveal: null,
};
const WINDOW: StealWindow = {
  remainingMs: 8_000,
  frozen: false,
  durationMs: 10_000,
  confirmedSelections: [],
  thief: null,
  passed: [],
};
const REVEAL: RevealView = {
  turnId: 'x',
  card: { title: 'Baśka', artist: 'Wilki', year: 1992 },
  cover: null,
  outcome: 'wrong',
  answer: null,
  steals: [],
  stolenBy: null,
};

const stealing = (steal: Partial<StealWindow>): TurnView => ({
  ...PLACING,
  step: 'stealing',
  position: 2,
  clock: null,
  steal: { ...WINDOW, ...steal },
});

describe('watchStage', () => {
  it('is selecting while the active player looks for a position', () => {
    expect(watchStage(PLACING, ME)).toBe('selecting');
  });

  it('is typing once the active player has confirmed a position', () => {
    const typing: TurnView = {
      ...PLACING,
      confirmedSelection: 2,
      clock: {
        name: 'answerStep',
        remainingMs: 14_000,
        frozen: false,
        durationMs: 20_000,
      },
    };
    expect(watchStage(typing, ME)).toBe('typing');
  });

  it('is stealopen while nobody has pressed "Kradnę!"', () => {
    expect(watchStage(stealing({}), ME)).toBe('stealopen');
  });

  it('is othersteals while another player is the thief', () => {
    expect(watchStage(stealing({ thief: { playerId: 'tomek', selecting: true } }), ME)).toBe('othersteals');
    expect(
      watchStage(
        stealing({
          thief: { playerId: 'tomek', selecting: false },
          confirmedSelections: [{ playerId: 'tomek', position: 3 }],
        }),
        ME,
      ),
    ).toBe('othersteals');
  });

  it('is isteal while I am the thief and select a position', () => {
    expect(watchStage(stealing({ thief: { playerId: ME, selecting: true } }), ME)).toBe('isteal');
  });

  it('is stealdone once my Confirmed selection is in, or my Selection time ran out', () => {
    expect(
      watchStage(
        stealing({
          thief: { playerId: ME, selecting: false },
          confirmedSelections: [{ playerId: ME, position: 3 }],
        }),
        ME,
      ),
    ).toBe('stealdone');
    expect(watchStage(stealing({ thief: { playerId: ME, selecting: false } }), ME)).toBe('stealdone');
  });

  it('is reveal once the song is shown', () => {
    expect(watchStage({ ...PLACING, step: 'revealed', position: 2, clock: null, reveal: REVEAL }, ME)).toBe('reveal');
  });
});
