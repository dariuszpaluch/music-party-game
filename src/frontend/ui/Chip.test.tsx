/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { Chip } from './Chip';

let container: HTMLDivElement;
let root: Root;

describe('Chip', () => {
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

  it('is a span that passes native span props through', () => {
    act(() =>
      root.render(
        <Chip id="c" title="tip" data-testid="chip">
          Runda 2
        </Chip>,
      ),
    );
    const chip = container.querySelector('span')!;
    expect(chip.id).toBe('c');
    expect(chip.title).toBe('tip');
    expect(chip.dataset.testid).toBe('chip');
    expect(container.querySelector('button')).toBeNull();
  });

  it('with onClick it is a button that gets the click event and native button props', () => {
    const onClick = jest.fn();
    act(() =>
      root.render(
        <Chip onClick={onClick} disabled data-testid="chip">
          niepewny
        </Chip>,
      ),
    );
    const button = container.querySelector('button')!;
    expect(button.dataset.testid).toBe('chip');
    expect(button.disabled).toBe(true);
    act(() => root.render(<Chip onClick={onClick}>niepewny</Chip>));
    act(() => container.querySelector('button')!.click());
    expect(onClick).toHaveBeenCalledWith(expect.objectContaining({ type: 'click' }));
  });
});
