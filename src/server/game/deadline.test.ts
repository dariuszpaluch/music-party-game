import { freezeDeadline, isOver, resumeDeadline, startDeadline, timeLeft } from './deadline';

const NOW = 1_000_000;

describe('a Deadline', () => {
  it('starts running with its full time, or frozen in a paused game', () => {
    expect(startDeadline(10_000, NOW)).toEqual({
      endsAt: NOW + 10_000,
      leftMs: null,
      ms: 10_000,
    });
    expect(startDeadline(10_000, NOW, true)).toEqual({
      endsAt: null,
      leftMs: 10_000,
      ms: 10_000,
    });
  });

  it('freezes with the time left, and a resume sets a new end from that time', () => {
    const frozen = freezeDeadline(startDeadline(10_000, NOW), NOW + 4_000);

    expect(frozen).toEqual({ endsAt: null, leftMs: 6_000, ms: 10_000 });
    expect(resumeDeadline(frozen, NOW + 50_000)).toEqual({
      endsAt: NOW + 56_000,
      leftMs: null,
      ms: 10_000,
    });
  });

  it('freezes with no time left after its end', () => {
    expect(freezeDeadline(startDeadline(10_000, NOW), NOW + 99_000)).toMatchObject({ endsAt: null, leftMs: 0 });
  });

  it('keeps its time when it is frozen again or resumed while it runs', () => {
    const running = startDeadline(10_000, NOW);
    const frozen = freezeDeadline(running, NOW + 4_000);

    expect(freezeDeadline(frozen, NOW + 9_000)).toBe(frozen);
    expect(resumeDeadline(running, NOW + 9_000)).toBe(running);
  });

  it('keeps the other fields of a Clock', () => {
    const clock = { name: 'ask' as const, ...startDeadline(10_000, NOW) };

    expect(freezeDeadline(clock, NOW + 1_000)).toEqual({
      name: 'ask',
      endsAt: null,
      leftMs: 9_000,
      ms: 10_000,
    });
  });

  it('tells the time left: never below 0, and the kept time while frozen', () => {
    const running = startDeadline(10_000, NOW);

    expect(timeLeft(running, NOW + 3_000)).toBe(7_000);
    expect(timeLeft(running, NOW + 99_000)).toBe(0);
    expect(timeLeft(freezeDeadline(running, NOW + 4_000), NOW + 99_000)).toBe(6_000);
  });

  it('is over from its end on, and never while frozen', () => {
    const running = startDeadline(10_000, NOW);

    expect(isOver(running, NOW + 9_999)).toBe(false);
    expect(isOver(running, NOW + 10_000)).toBe(true);
    expect(isOver(freezeDeadline(running, NOW + 4_000), NOW + 99_000)).toBe(false);
  });
});
