/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { TimedClock } from '../shared/useCountdown';
import { mount, type Mounted } from '../testing/mount';
import { ClockRing } from './ClockRing';

let clock: TimedClock;

const pass = (ms: number): void => act(() => jest.advanceTimersByTime(ms));

const arcOf = ({ container }: Mounted): SVGCircleElement => container.querySelector<SVGCircleElement>('.arc')!;

const motionOf = (screen: Mounted) => {
  const { style } = arcOf(screen);

  return {
    window: style.getPropertyValue('--window'),
    spent: style.getPropertyValue('--spent'),
    play: style.getPropertyValue('--play'),
  };
};

const stillShareOf = (screen: Mounted): number => {
  const arc = arcOf(screen);

  return 1 - Number(arc.getAttribute('stroke-dashoffset')) / Number(arc.getAttribute('stroke-dasharray'));
};

beforeEach(() => {
  jest.useFakeTimers();
  clock = { remainingMs: 6_200, frozen: false, durationMs: 10_000 };
});

afterEach(() => jest.useRealTimers());

describe('ClockRing', () => {
  it.each([
    [10_000, '10'],
    [6_200, '7'],
    [400, '1'],
    [0, '0'],
    [-1_500, '0'],
  ])('shows %i ms left as %s seconds', (remainingMs, seconds) => {
    const { container } = mount(<ClockRing clock={{ ...clock, remainingMs }} tone="steal" />);
    expect(container.querySelector('[role="timer"]')?.textContent).toBe(seconds);
  });

  it('draws no NaN when the full time is 0', () => {
    const { container } = mount(<ClockRing clock={{ ...clock, remainingMs: 0, durationMs: 0 }} />);
    expect(container.innerHTML).not.toContain('NaN');
  });

  it('names the clock with the seconds and the unit, or with the label of the screen', () => {
    const nameOf = ({ container }: Mounted) => container.querySelector('[role="timer"]')?.getAttribute('aria-label');

    expect(nameOf(mount(<ClockRing clock={clock} />))).toBe('7 s');
    expect(nameOf(mount(<ClockRing clock={clock} label={(seconds) => `Time: ${seconds}`} />))).toBe('Time: 7');
  });

  it.each([
    ['turn', 'turn'],
    ['title', 'title'],
    ['steal', 'steal'],
    ['miss', 'miss'],
  ] as const)('puts the %s tone on the ring', (tone, className) => {
    const { container } = mount(<ClockRing clock={clock} tone={tone} />);
    expect(container.firstElementChild?.className).toContain(className);
  });

  it('moves from the time left, and a new second does not start the movement again', () => {
    const screen = mount(<ClockRing clock={clock} />);
    const arc = arcOf(screen);
    expect(motionOf(screen)).toEqual({ window: '10000ms', spent: '3800ms', play: 'running' });

    pass(1_000);
    expect(arcOf(screen)).toBe(arc);
    expect(motionOf(screen)).toEqual({ window: '10000ms', spent: '3800ms', play: 'running' });
  });

  it('a ring that opens in the middle of a clock starts from the time that is left now', () => {
    mount(<ClockRing clock={clock} />);
    pass(2_000);

    expect(motionOf(mount(<ClockRing clock={clock} />))).toEqual({
      window: '10000ms',
      spent: '5800ms',
      play: 'running',
    });
  });

  it('starts the movement again for a new clock, also with the same time left', () => {
    const screen = mount(<ClockRing clock={clock} />);
    const arc = arcOf(screen);

    pass(3_000);
    screen.rerender(<ClockRing clock={{ ...clock }} />);
    expect(arcOf(screen)).not.toBe(arc);
    expect(motionOf(screen)).toEqual({ window: '10000ms', spent: '3800ms', play: 'running' });
  });

  it('stands still while the clock is frozen', () => {
    const screen = mount(<ClockRing clock={{ ...clock, frozen: true }} />);

    pass(3_000);
    expect(motionOf(screen)).toEqual({ window: '10000ms', spent: '3800ms', play: 'paused' });
    expect(stillShareOf(screen)).toBeCloseTo(0.7);
  });

  it('without movement shows the share of the seconds left', () => {
    const screen = mount(<ClockRing clock={clock} />);
    expect(stillShareOf(screen)).toBeCloseTo(0.7);
    pass(200);
    expect(stillShareOf(screen)).toBeCloseTo(0.6);
    pass(6_000);
    expect(stillShareOf(screen)).toBeCloseTo(0);
  });
});
