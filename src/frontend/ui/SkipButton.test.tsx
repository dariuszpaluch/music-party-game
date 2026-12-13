/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { SkipButton } from './SkipButton';

let container: HTMLDivElement;
let root: Root;

/** @returns the skip button. */
const button = (): HTMLButtonElement => container.querySelector('button')!;

describe('SkipButton', () => {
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

  it.each([
    [
      'pl',
      'Pomiń',
      'Pomiń piosenkę za 1 żeton',
      'Płacisz żeton i dostajesz inną piosenkę. Ta piosenka zostaje w grze.',
    ],
    ['en', 'Skip', 'Skip the song for 1 token', 'You pay a token and get another song. This song stays in the game.'],
  ] as const)('in %s shows the label, the cost badge, the name and the title', (lang, label, name, title) => {
    act(() => root.render(<SkipButton lang={lang} />));
    expect(button().textContent).toBe(label);
    expect(container.textContent).toBe(`${label}1`);
    expect(button().getAttribute('aria-label')).toBe(name);
    expect(button().title).toBe(title);
  });

  it('calls onClick, and does nothing when disabled (no token)', () => {
    const onClick = jest.fn();
    act(() => root.render(<SkipButton onClick={onClick} data-testid="skip" />));
    act(() => button().click());
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(button().dataset.testid).toBe('skip');
    act(() => root.render(<SkipButton onClick={onClick} disabled />));
    expect(button().disabled).toBe(true);
    act(() => button().click());
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
