/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { DICTIONARY, LANGS } from '../shared/i18n';
import { NeonSign, type NeonWord } from './NeonSign';

const WORDS: NeonWord[] = ['hit', 'miss', 'stolen', 'stolenCard', 'steal', 'steals', 'yourTurn'];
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
 * Pretends to be a browser whose motion setting can change while the page is open.
 * @returns a function that flips the setting and tells the listeners.
 */
const mockChangingMotion = (): ((reduce: boolean) => void) => {
  let reduce = false;
  const listeners = new Set<() => void>();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return reduce;
    },
    media: query,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  })) as unknown as typeof window.matchMedia;
  return (next) => {
    reduce = next;
    listeners.forEach((listener) => listener());
  };
};

describe('NeonSign', () => {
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

  it.each(LANGS)('has every sign word in %s', (lang) => {
    WORDS.forEach((word) => expect(DICTIONARY[lang].neonSigns[word]).toMatch(/\S/));
  });

  it('is named by its word and hides the letters from screen readers', () => {
    mockMotion(false);
    act(() => root.render(<NeonSign tone="miss" word="miss" lang="en" />));
    const sign = container.querySelector('[role="img"]')!;
    expect(sign.getAttribute('aria-label')).toBe('MISS');
    expect(sign.querySelector('[aria-hidden="true"]')!.textContent).toBe('MISS');
  });

  it('shows free text (a name with Polish letters) and the gold and pink tones', () => {
    mockMotion(false);
    act(() => root.render(<NeonSign tone="gold" text="MAŁGORZATA-ŹDŹBŁO" />));
    const sign = container.querySelector('[role="img"]')!;
    expect(sign.getAttribute('aria-label')).toBe('MAŁGORZATA-ŹDŹBŁO');
    expect(sign.querySelector('[aria-hidden="true"]')!.textContent).toBe('MAŁGORZATA-ŹDŹBŁO');
    expect(sign.className).toContain('gold');
    act(() => root.render(<NeonSign tone="pink" text="LISTA PRZEBOJÓW" mode="faulty" />));
    expect(container.querySelector('[role="img"]')!.className).toContain('pink');
  });

  it('strikes the letters on while motion is allowed, with the last letter loose when broken', () => {
    mockMotion(false);
    act(() => root.render(<NeonSign tone="miss" word="miss" mode="broken" />));
    expect(container.querySelector('.live')).not.toBeNull();
    expect(container.querySelector('.still')).toBeNull();
    expect(container.querySelectorAll('.drop')).toHaveLength(1);
    expect(container.querySelector('.drop')!.textContent).toBe('O');
  });

  it('renders no animation class with reduced motion, also for broken and tube', () => {
    mockMotion(true);
    act(() => root.render(<NeonSign tone="miss" word="miss" mode="broken" />));
    expect(container.querySelector('.live')).toBeNull();
    expect(container.querySelector('.still')).not.toBeNull();
    expect(container.querySelector('.sparks')).toBeNull();
    act(() => root.render(<NeonSign tone="steal" word="steals" mode="tube" />));
    expect(container.querySelector('.live')).toBeNull();
  });

  it('switches to the still sign when the motion setting changes, and sets the language of the sign', () => {
    const setReduced = mockChangingMotion();
    act(() => root.render(<NeonSign tone="hit" word="hit" lang="en" />));
    expect(container.querySelector('.live')).not.toBeNull();
    expect(container.querySelector('[role="img"]')!.getAttribute('lang')).toBe('en');
    act(() => setReduced(true));
    expect(container.querySelector('.live')).toBeNull();
    expect(container.querySelector('.still')).not.toBeNull();
  });

  it('stays hidden and does not animate until the Monoton font is loaded', async () => {
    mockMotion(false);
    let loaded!: () => void;
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load: () => new Promise<void>((resolve) => (loaded = resolve)) },
    });
    try {
      act(() => root.render(<NeonSign tone="hit" word="hit" />));
      expect(container.querySelector('.pending')).not.toBeNull();
      expect(container.querySelector('.live')).toBeNull();
      await act(async () => loaded());
      expect(container.querySelector('.pending')).toBeNull();
      expect(container.querySelector('.live')).not.toBeNull();
    } finally {
      Reflect.deleteProperty(document, 'fonts');
    }
  });
});
