/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { DICTIONARY, LANGS } from '../shared/i18n';
import { NeonSign, type NeonWord } from './NeonSign';

const WORDS: NeonWord[] = ['hit', 'miss', 'stolen', 'steal', 'steals'];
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
    act(() => root.render(<NeonSign role="miss" word="miss" lang="en" />));
    const sign = container.querySelector('[role="img"]')!;
    expect(sign.getAttribute('aria-label')).toBe('MISS');
    expect(sign.querySelector('[aria-hidden="true"]')!.textContent).toBe('MISS');
  });

  it('strikes the letters on while motion is allowed, with the last letter loose when broken', () => {
    mockMotion(false);
    act(() => root.render(<NeonSign role="miss" word="miss" mode="broken" />));
    expect(container.querySelector('.live')).not.toBeNull();
    expect(container.querySelector('.still')).toBeNull();
    expect(container.querySelectorAll('.drop')).toHaveLength(1);
    expect(container.querySelector('.drop')!.textContent).toBe('O');
  });

  it('renders no animation class with reduced motion, also for broken and tube', () => {
    mockMotion(true);
    act(() => root.render(<NeonSign role="miss" word="miss" mode="broken" />));
    expect(container.querySelector('.live')).toBeNull();
    expect(container.querySelector('.still')).not.toBeNull();
    expect(container.querySelector('.sparks')).toBeNull();
    act(() => root.render(<NeonSign role="steal" word="steals" mode="tube" />));
    expect(container.querySelector('.live')).toBeNull();
  });
});
