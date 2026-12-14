import type { RevealView, StealWindow, TurnView } from '../../shared/game';
import { isStealStage, watchStage, type WatchStage } from './watchStage';

const ME = 'me';
const GUESSING: TurnView = {
  playerId: 'kasia',
  step: 'guessing',
  gap: null,
  pickedGap: null,
  selectedGap: null,
  steal: null,
  clock: {
    name: 'gapPick',
    remainingMs: 42_000,
    frozen: false,
    durationMs: 60_000,
  },
  reveal: null,
};
const WINDOW: StealWindow = {
  remainingMs: 8_000,
  frozen: false,
  durationMs: 10_000,
  picks: [],
  thief: null,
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

/** A turn in the steal step with the given window. */
const stealing = (steal: Partial<StealWindow>): TurnView => ({
  ...GUESSING,
  step: 'stealing',
  gap: 2,
  clock: null,
  steal: { ...WINDOW, ...steal },
});

describe('watchStage', () => {
  it('is picking while the active player looks for a gap', () => {
    expect(watchStage(GUESSING, ME)).toBe('picking');
  });

  it('is typing once the active player has confirmed a gap', () => {
    const typing: TurnView = {
      ...GUESSING,
      pickedGap: 2,
      clock: {
        name: 'title',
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
    expect(watchStage(stealing({ thief: { playerId: 'tomek', picking: true } }), ME)).toBe('othersteals');
    expect(
      watchStage(
        stealing({
          thief: { playerId: 'tomek', picking: false },
          picks: [{ playerId: 'tomek', gap: 3 }],
        }),
        ME,
      ),
    ).toBe('othersteals');
  });

  it('is isteal while I am the thief and pick a gap', () => {
    expect(watchStage(stealing({ thief: { playerId: ME, picking: true } }), ME)).toBe('isteal');
  });

  it('is stealdone once my pick is in, or my pick time ran out', () => {
    expect(
      watchStage(
        stealing({
          thief: { playerId: ME, picking: false },
          picks: [{ playerId: ME, gap: 3 }],
        }),
        ME,
      ),
    ).toBe('stealdone');
    expect(watchStage(stealing({ thief: { playerId: ME, picking: false } }), ME)).toBe('stealdone');
  });

  it('is reveal once the song is shown', () => {
    expect(watchStage({ ...GUESSING, step: 'revealed', gap: 2, clock: null, reveal: REVEAL }, ME)).toBe('reveal');
  });
});

describe('isStealStage', () => {
  it('is true for the four steal stages only', () => {
    const stages: WatchStage[] = ['picking', 'typing', 'stealopen', 'othersteals', 'isteal', 'stealdone', 'reveal'];
    expect(stages.filter(isStealStage)).toEqual(['stealopen', 'othersteals', 'isteal', 'stealdone']);
  });
});
