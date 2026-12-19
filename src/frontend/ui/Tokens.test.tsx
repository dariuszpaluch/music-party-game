/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { Tokens } from './Tokens';

let container: HTMLDivElement;
let root: Root;

describe('Tokens', () => {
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

  it('names the count and the maximum', () => {
    act(() => root.render(<Tokens count={2} max={5} />));
    expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('2 z 5 żetonów');
  });

  it('never says more tokens than the maximum', () => {
    act(() => root.render(<Tokens count={7} max={5} />));
    expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('5 z 5 żetonów');
  });
});
