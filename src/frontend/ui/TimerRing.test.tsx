/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { TimerRing } from './TimerRing';

let container: HTMLDivElement;
let root: Root;

describe('TimerRing', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each([
    [10_000, '10'],
    [6_200, '7'],
    [400, '1'],
    [0, '0'],
  ])('shows %i ms left as %s seconds', (leftMs, seconds) => {
    act(() => root.render(<TimerRing leftMs={leftMs} totalMs={10_000} tone="steal" />));
    expect(container.querySelector('[role="timer"]')?.textContent).toBe(seconds);
  });

  it('never shows less than 0 seconds', () => {
    act(() => root.render(<TimerRing leftMs={-1_500} totalMs={10_000} />));
    expect(container.querySelector('[role="timer"]')?.textContent).toBe('0');
  });

  it('draws no NaN when the full time is 0', () => {
    act(() => root.render(<TimerRing leftMs={0} totalMs={0} />));
    expect(container.innerHTML).not.toContain('NaN');
  });

  it('names the timer with the seconds and the unit', () => {
    act(() => root.render(<TimerRing leftMs={6_200} totalMs={10_000} />));
    expect(container.querySelector('[role="timer"]')?.getAttribute('aria-label')).toBe('7 s');
  });

  it.each([
    ['turn', 'turn'],
    ['title', 'title'],
    ['steal', 'steal'],
    ['miss', 'miss'],
  ] as const)('puts the %s tone on the ring', (tone, className) => {
    act(() => root.render(<TimerRing leftMs={5_000} totalMs={10_000} tone={tone} />));
    expect(container.firstElementChild?.className).toContain(className);
  });
});
