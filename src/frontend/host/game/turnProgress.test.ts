import { pillStatesOf, turnProgressOf } from './turnProgress';

const STEAL = { remainingMs: 5_000, frozen: false, durationMs: 10_000, picks: [], thief: null };

describe('turnProgressOf', () => {
  it('is the gap step while nobody has picked a gap', () => {
    expect(turnProgressOf({ gap: null, pickedGap: null, steal: null })).toBe(0);
  });

  it('is the title step once a gap is picked', () => {
    expect(turnProgressOf({ gap: null, pickedGap: 2, steal: null })).toBe(1);
  });

  it('has every step done in the steal window', () => {
    expect(turnProgressOf({ gap: 2, pickedGap: 2, steal: STEAL })).toBe(3);
  });

  it('has every step done when the gap is locked without a steal window', () => {
    expect(turnProgressOf({ gap: 2, pickedGap: null, steal: null })).toBe(3);
  });
});

describe('pillStatesOf', () => {
  it('marks the steps before the current one done and the ones after waiting', () => {
    expect(pillStatesOf(0)).toEqual(['active', 'waiting', 'waiting']);
    expect(pillStatesOf(1)).toEqual(['done', 'active', 'waiting']);
    expect(pillStatesOf(3)).toEqual(['done', 'done', 'done']);
  });
});
