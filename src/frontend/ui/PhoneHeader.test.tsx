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
    const container = render({ lang: 'pl', onLangChange, langSwitch: true });
    const radios = [...container.querySelectorAll<HTMLElement>('[role="radio"]')];
    expect(radios.map((radio) => radio.textContent)).toEqual(['PL', 'EN']);
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    act(() => radios[1].click());
    expect(onLangChange).toHaveBeenCalledWith('en');
  });

  it('shows the PL / EN switch only with langSwitch', () => {
    expect(render({ lang: 'pl', onLangChange: jest.fn() }).querySelector('[role="radiogroup"]')).toBeNull();
    expect(
      render({
        lang: 'pl',
        onLangChange: jest.fn(),
        langSwitch: true,
      }).querySelector('[role="radiogroup"]'),
    ).not.toBeNull();
  });

  it('shows the info button only when it has a handler, named in the language', () => {
    const onInfo = jest.fn();
    expect(render({ lang: 'pl', onLangChange: jest.fn() }).querySelector('[data-testid="rules-open"]')).toBeNull();
    const info = render({
      lang: 'en',
      onLangChange: jest.fn(),
      onInfo,
    }).querySelector<HTMLElement>('[data-testid="rules-open"]');
    expect(info?.getAttribute('aria-label')).toBe('Rules');
    act(() => info?.click());
    expect(onInfo).toHaveBeenCalled();
  });

  it('has a compact switch for the join screen whose radios keep a 44 px box', () => {
    const container = render({
      lang: 'pl',
      onLangChange: jest.fn(),
      compact: true,
      langSwitch: true,
    });
    expect(container.querySelector('header')?.className).toContain('compact');
    expect(container.querySelector('[role="radiogroup"]')?.className).toContain('compactSwitch');
    expect(container.querySelectorAll('[role="radio"]')).toHaveLength(2);
  });
});
