/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { mount } from '../testing/mount';
import { parseView, useCountdown, type Running } from './useCountdown';

const pass = (ms: number): void => act(() => jest.advanceTimersByTime(ms));

const running = (remainingMs: number): Running => ({ remainingMs, frozen: false });

const watch = (clock: Running | null) => {
  const shown: number[] = [];

  const Probe = ({ steal }: { steal: Running | null }) => {
    shown.push(useCountdown(steal));

    return null;
  };

  const { rerender } = mount(<Probe steal={clock} />);

  return { shown, show: (next: Running | null) => rerender(<Probe steal={next} />) };
};

beforeEach(() => jest.useFakeTimers());

afterEach(() => jest.useRealTimers());

describe('useCountdown', () => {
  it('starts at the time left, rounded up, and is 0 without a clock', () => {
    expect(watch(running(6_200)).shown).toEqual([7]);
    expect(watch(null).shown).toEqual([0]);
  });

  it('renders once for each new second, and not between them', () => {
    const { shown } = watch(running(3_000));

    pass(999);
    expect(shown).toEqual([3]);
    pass(1);
    expect(shown).toEqual([3, 2]);
    pass(1_000);
    pass(1_000);
    expect(shown).toEqual([3, 2, 1, 0]);
    pass(60_000);
    expect(shown).toEqual([3, 2, 1, 0]);
  });

  it('changes the first time after the part of a second that is left', () => {
    const { shown } = watch(running(2_300));

    pass(299);
    expect(shown).toEqual([3]);
    pass(1);
    expect(shown).toEqual([3, 2]);
  });

  it('shows 1 until the clock ends, and then 0', () => {
    const { shown } = watch(running(1_000));

    pass(999);
    expect(shown.at(-1)).toBe(1);
    pass(1);
    expect(shown.at(-1)).toBe(0);
  });

  it('stands still while the clock is frozen, and goes on after the resume', () => {
    const clock = watch(running(5_000));

    pass(1_500);
    clock.show({ remainingMs: 3_500, frozen: true });
    pass(10_000);
    expect(clock.shown.at(-1)).toBe(4);

    clock.show(running(3_500));
    pass(499);
    expect(clock.shown.at(-1)).toBe(4);
    pass(1);
    expect(clock.shown.at(-1)).toBe(3);
  });

  it('follows a new clock at once', () => {
    const clock = watch(running(3_000));

    pass(1_200);
    clock.show(running(20_000));
    expect(clock.shown).toEqual([3, 2, 20]);
    pass(1_000);
    expect(clock.shown).toEqual([3, 2, 20, 19]);
  });

  it('counts from the moment the view came, also on a screen that opens later', () => {
    const { turn } = parseView<{ turn: { clock: Running } }>('{"turn":{"clock":{"remainingMs":10000,"frozen":false}}}');

    pass(4_000);
    expect(watch(turn.clock).shown).toEqual([6]);
  });

  it('shows the right second at once when the timeout fires too long after its time', () => {
    const { shown } = watch(running(9_000));
    const asleep = jest.spyOn(performance, 'now').mockReturnValue(performance.now() + 5_400);

    pass(1_000);
    expect(shown).toEqual([9, 4]);
    asleep.mockRestore();
  });
});
