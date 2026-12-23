/**
 * @jest-environment jsdom
 */
import { mount } from '../testing/mount';
import { Logo } from './Logo';

describe('Logo', () => {
  const render = (props: Parameters<typeof Logo>[0]): HTMLElement => mount(<Logo {...props} />).container;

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
