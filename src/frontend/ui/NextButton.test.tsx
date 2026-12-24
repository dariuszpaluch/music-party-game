/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { mount } from '../testing/mount';
import { NextButton, type NextState } from './NextButton';

describe('NextButton', () => {
  it.each<[NextState, boolean]>([
    ['locked', true],
    ['waiting', true],
    ['counting', false],
    ['ready', false],
  ])('in the %s state disabled is %s', (state, disabled) => {
    const { container } = mount(<NextButton state={state}>Następny: Ola</NextButton>);
    expect(container.querySelector('button')?.disabled).toBe(disabled);
  });

  it('lets the screen decide with disabled', () => {
    const { container } = mount(
      <NextButton state="waiting" disabled={false}>
        Następny: Ola
      </NextButton>,
    );
    expect(container.querySelector('button')?.disabled).toBe(false);
  });

  const CLOCK = { remainingMs: 6_200, frozen: false, durationMs: 10_000 };

  const render = (state: NextState): HTMLButtonElement => {
    const { container } = mount(
      <NextButton state={state} clock={{ ...CLOCK }}>
        Następny: Ola
      </NextButton>,
    );
    const button = container.querySelector('button');

    if (!button) {
      throw new Error('no button');
    }

    return button;
  };

  it('in the counting state shows no seconds, but its label gives them to a screen reader', () => {
    const button = render('counting');
    const seconds = [...button.querySelectorAll('span')].find((span) => span.textContent === 'za 7 s');
    expect(button.textContent).toContain('Następny: Ola');
    expect(seconds?.className).toBe('hint');
  });

  it('in the counting state fills with the time that passed, and the still fill changes once a second', () => {
    jest.useFakeTimers();

    try {
      const button = render('counting');
      const fill = button.querySelector<HTMLElement>('.fill')!;
      const stillFill = (): number => Number(button.style.getPropertyValue('--fill'));
      const motionOf = (): string[] =>
        ['--window', '--spent', '--play'].map((name) => fill.style.getPropertyValue(name));
      expect(button.className).toContain('counting');
      expect(motionOf()).toEqual(['10000ms', '3800ms', 'running']);
      expect(stillFill()).toBeCloseTo(0.3);

      act(() => jest.advanceTimersByTime(200));
      expect(stillFill()).toBeCloseTo(0.4);
      expect(motionOf()).toEqual(['10000ms', '3800ms', 'running']);
      expect(button.querySelector('.fill')).toBe(fill);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each<NextState>(['locked', 'waiting', 'ready'])('in the %s state has no fill and no seconds', (state) => {
    const button = render(state);
    expect(button.className).not.toContain('counting');
    expect(button.querySelector('.fill')).toBeNull();
    expect(button.textContent).not.toContain('za 7 s');
  });
});
