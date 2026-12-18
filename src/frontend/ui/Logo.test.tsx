/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { Logo } from './Logo';

describe('Logo', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  const render = (props: Parameters<typeof Logo>[0]): HTMLElement => {
    const container = document.createElement('div');
    act(() => createRoot(container).render(<Logo {...props} />));

    return container;
  };

  it('is one image named Music Party, with or without the sign', () => {
    expect(render({}).querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Music Party');
    expect(render({}).textContent).toBe('MUSICPARTY');
    expect(render({ sign: false }).textContent).toBe('');
    expect(render({}).querySelector('.spin')).not.toBeNull();
  });

  it('stands still with reduced motion', () => {
    window.matchMedia = ((query: string) => ({
      matches: true,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    expect(render({}).querySelector('.flicker, .spin')).toBeNull();
  });
});
