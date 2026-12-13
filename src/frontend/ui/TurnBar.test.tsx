/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { TurnBar, type TurnBarProps } from './TurnBar';

let container: HTMLDivElement;
let root: Root;

/**
 * Pretends the person asked for less motion (or not).
 * @param reduce - The value of `prefers-reduced-motion: reduce`.
 */
const mockMotion = (reduce: boolean): void => {
  window.matchMedia = ((query: string) => ({
    matches: reduce,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
};

/**
 * Renders a turn bar with a frozen clock of 42 s out of 60 s, unless the props say otherwise.
 * @param props - The props that differ from the default.
 */
const render = (props: Partial<TurnBarProps> & Pick<TurnBarProps, 'tone'>): void =>
  act(() =>
    root.render(
      <TurnBar
        sub="Gdzie pasuje piosenka?"
        clock={{ remainingMs: 42_000, durationMs: 60_000, frozen: true }}
        {...props}
      />,
    ),
  );

/** @returns the neon sign of the bar. */
const sign = (): Element => container.querySelector('[role="img"]')!;

describe('TurnBar', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    mockMotion(false);
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each([
    ['yellow', 'pl', 'TWOJA TURA', 'U'],
    ['lime', 'pl', 'KRADNIESZ!', 'E'],
    ['yellow', 'en', 'YOUR TURN', 'R'],
    ['lime', 'en', 'STEAL!', null],
  ] as const)('the %s bar in %s reads %s as one word, the 7th letter faulty', (tone, lang, word, faulty) => {
    render({ tone, lang });
    expect(sign().getAttribute('aria-label')).toBe(word);
    expect(sign().querySelector('[aria-hidden="true"]')!.textContent).toBe(word);
    expect(container.firstElementChild!.className).toContain(tone);
    expect(container.querySelector('.faulty')?.textContent ?? null).toBe(faulty);
  });

  it('shows the sub line and the seconds left on a ring in the colour of the bar', () => {
    render({ tone: 'lime', sub: 'Wybierz miejsce', clock: { remainingMs: 6_200, durationMs: 10_000, frozen: true } });
    expect(container.textContent).toContain('Wybierz miejsce');
    expect(container.querySelector('[role="timer"]')!.getAttribute('aria-label')).toBe('7 s');
    expect(container.querySelector('[role="timer"]')!.parentElement!.className).toContain('steal');
    render({ tone: 'yellow' });
    expect(container.querySelector('[role="timer"]')!.parentElement!.className).toContain('turn');
  });

  it('counts the running clock down', () => {
    jest.useFakeTimers();
    try {
      render({ tone: 'yellow', clock: { remainingMs: 10_000, durationMs: 10_000, frozen: false } });
      act(() => jest.advanceTimersByTime(3_000));
      expect(container.querySelector('[role="timer"]')!.getAttribute('aria-label')).toBe('7 s');
    } finally {
      jest.useRealTimers();
    }
  });

  it('has no ring without a clock', () => {
    render({ tone: 'yellow', clock: null });
    expect(container.querySelector('[role="timer"]')).toBeNull();
  });

  it('does not animate the sign with reduced motion', () => {
    mockMotion(true);
    render({ tone: 'yellow' });
    expect(container.querySelector('.live')).toBeNull();
    expect(container.querySelector('.still')).not.toBeNull();
  });

  it('passes native div props to the bar', () => {
    act(() => root.render(<TurnBar tone="yellow" sub="" clock={null} data-testid="gap-clock" />));
    expect(container.querySelector('[data-testid="gap-clock"]')).toBe(container.firstElementChild);
  });
});
