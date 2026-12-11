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
});
