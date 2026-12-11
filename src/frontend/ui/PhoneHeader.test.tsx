/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { PhoneHeader } from './PhoneHeader';

describe('PhoneHeader', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  /**
   * Renders the header into the document.
   * @param props - Props of the header.
   * @returns the container.
   */
  const render = (props: Parameters<typeof PhoneHeader>[0]): HTMLElement => {
    const container = document.createElement('div');
    document.body.append(container);
    act(() => createRoot(container).render(<PhoneHeader {...props} />));
    return container;
  };

  it('switches the language with the PL / EN radios', () => {
    const onLangChange = jest.fn();
    const container = render({ lang: 'pl', onLangChange });
    const radios = [...container.querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(radios.map((radio) => radio.textContent)).toEqual(['PL', 'EN']);
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    act(() => radios[1].click());
    expect(onLangChange).toHaveBeenCalledWith('en');
  });

  it('shows the info button only when it has a handler, named in the language', () => {
    const onInfo = jest.fn();
    expect(render({ lang: 'pl', onLangChange: jest.fn() }).querySelector('[data-testid="rules-open"]')).toBeNull();
    const info = render({ lang: 'en', onLangChange: jest.fn(), onInfo }).querySelector<HTMLElement>(
      '[data-testid="rules-open"]',
    );
    expect(info?.getAttribute('aria-label')).toBe('Rules');
    act(() => info?.click());
    expect(onInfo).toHaveBeenCalled();
  });
});
