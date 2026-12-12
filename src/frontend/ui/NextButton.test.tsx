/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { NextButton, type NextState } from './NextButton';

describe('NextButton', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  it.each<[NextState, boolean]>([
    ['locked', true],
    ['waiting', true],
    ['counting', false],
    ['ready', false],
  ])('in the %s state disabled is %s', (state, disabled) => {
    const container = document.createElement('div');
    document.body.append(container);
    act(() => createRoot(container).render(<NextButton state={state}>Następny: Ola</NextButton>));
    expect(container.querySelector('button')?.disabled).toBe(disabled);
  });

  it('lets the screen decide with disabled', () => {
    const container = document.createElement('div');
    document.body.append(container);
    act(() =>
      createRoot(container).render(
        <NextButton state="waiting" disabled={false}>
          Następny: Ola
        </NextButton>,
      ),
    );
    expect(container.querySelector('button')?.disabled).toBe(false);
  });
});
