/**
 * @jest-environment jsdom
 */
import { act, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { Segmented } from './Segmented';

type Lang = 'pl' | 'en' | 'de';

const OPTIONS = [
  { value: 'pl', label: 'PL' },
  { value: 'en', label: 'EN' },
  { value: 'de', label: 'DE', badge: 2 },
] as const;

let container: HTMLDivElement;
let root: Root;
const onChange = jest.fn<void, [Lang]>();

/**
 * A screen that keeps the value, like the real ones do.
 * @returns the control.
 */
const Screen = (): ReactNode => {
  const [lang, setLang] = useState<Lang>('pl');
  return (
    <Segmented
      options={OPTIONS}
      value={lang}
      aria-label="Język"
      onChange={(next) => {
        onChange(next);
        setLang(next);
      }}
    />
  );
};

/**
 * The option buttons in order.
 * @returns the radios.
 */
const radios = (): HTMLButtonElement[] => [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')];

/**
 * Presses a key on the focused element.
 * @param key - Key name, e.g. `ArrowRight`.
 */
const press = (key: string): void => {
  act(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
};

describe('Segmented', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<Screen />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('is a named radio group with the chosen option checked and the only one in the tab order', () => {
    const group = container.querySelector('[role="radiogroup"]');
    expect(group?.getAttribute('aria-label')).toBe('Język');
    expect(radios().map((radio) => radio.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false']);
    expect(radios().map((radio) => radio.tabIndex)).toEqual([0, -1, -1]);
    expect(radios()[2].textContent).toBe('DE2');
  });

  it('a click picks the option', () => {
    act(() => radios()[1].click());
    expect(onChange).toHaveBeenLastCalledWith('en');
    expect(radios()[1].getAttribute('aria-checked')).toBe('true');
    expect(radios().map((radio) => radio.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('a click on the chosen option does not report a change', () => {
    act(() => radios()[0].click());
    expect(onChange).not.toHaveBeenCalled();
  });

  it('arrow keys move the choice and the focus, and wrap around', () => {
    act(() => radios()[0].focus());
    press('ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith('en');
    expect(document.activeElement).toBe(radios()[1]);
    press('ArrowDown');
    expect(onChange).toHaveBeenLastCalledWith('de');
    press('ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith('pl');
    expect(document.activeElement).toBe(radios()[0]);
    press('ArrowLeft');
    expect(onChange).toHaveBeenLastCalledWith('de');
    press('ArrowUp');
    expect(onChange).toHaveBeenLastCalledWith('en');
    expect(document.activeElement).toBe(radios()[1]);
  });

  it('Home and End jump to the first and the last option', () => {
    act(() => radios()[0].focus());
    press('End');
    expect(onChange).toHaveBeenLastCalledWith('de');
    expect(document.activeElement).toBe(radios()[2]);
    press('Home');
    expect(onChange).toHaveBeenLastCalledWith('pl');
    expect(document.activeElement).toBe(radios()[0]);
  });

  it('other keys do nothing', () => {
    act(() => radios()[0].focus());
    press('a');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('skips a disabled option with the keys and does not pick it by click', () => {
    act(() =>
      root.render(
        <Segmented
          options={[OPTIONS[0], { ...OPTIONS[1], disabled: true }, OPTIONS[2]]}
          value="pl"
          aria-label="Język"
          onChange={onChange}
        />,
      ),
    );
    expect(radios()[1].disabled).toBe(true);
    act(() => radios()[1].click());
    expect(onChange).not.toHaveBeenCalled();
    act(() => radios()[0].focus());
    press('ArrowRight');
    expect(onChange).toHaveBeenLastCalledWith('de');
    expect(document.activeElement).toBe(radios()[2]);
  });

  it('a disabled group disables every option and leaves none in the tab order', () => {
    act(() => root.render(<Segmented options={OPTIONS} value="pl" aria-label="Język" onChange={onChange} disabled />));
    expect(radios().every((radio) => radio.disabled)).toBe(true);
    act(() => radios()[1].click());
    expect(onChange).not.toHaveBeenCalled();
  });
});
