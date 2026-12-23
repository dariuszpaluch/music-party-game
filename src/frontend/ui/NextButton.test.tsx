/**
 * @jest-environment jsdom
 */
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

  const render = (state: NextState): HTMLButtonElement => {
    const { container } = mount(
      <NextButton state={state} seconds={7} fill={0.4}>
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

  it('in the counting state fills and glows with the time that passed', () => {
    const button = render('counting');
    expect(button.className).toContain('counting');
    expect(button.style.getPropertyValue('--fill')).toBe('0.4');
  });

  it.each<NextState>(['locked', 'waiting', 'ready'])('in the %s state has no fill and no seconds', (state) => {
    const button = render(state);
    expect(button.className).not.toContain('counting');
    expect(button.textContent).not.toContain('za 7 s');
  });
});
