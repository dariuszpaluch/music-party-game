/**
 * @jest-environment jsdom
 */
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { Button } from './Button';

let container: HTMLDivElement;
let root: Root;

/**
 * Renders a node into a fresh container in the document.
 * @param node - What to render.
 * @returns the first button in the container.
 */
const render = (node: ReactNode): HTMLButtonElement => {
  act(() => root.render(node));
  const button = container.querySelector('button');
  if (!button) throw new Error('no button rendered');
  return button;
};

describe('Button', () => {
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

  it('runs onClick when pressed', () => {
    const onClick = jest.fn();
    const button = render(<Button onClick={onClick}>Dalej</Button>);
    act(() => button.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(button.type).toBe('button');
  });

  it('is a real disabled button that does not run onClick', () => {
    const onClick = jest.fn();
    const button = render(
      <Button disabled onClick={onClick}>
        Zatwierdź
      </Button>,
    );
    act(() => button.click());
    expect(button.disabled).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('while loading is busy, keeps its label and does not run onClick or submit the form', () => {
    const onClick = jest.fn();
    const onSubmit = jest.fn((event: SubmitEvent) => event.preventDefault());
    act(() =>
      root.render(
        <form onSubmit={(event) => onSubmit(event.nativeEvent as SubmitEvent)}>
          <Button type="submit" variant="primary" loading onClick={onClick}>
            Dołącz
          </Button>
        </form>,
      ),
    );
    const button = container.querySelector('button')!;
    act(() => button.click());
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.textContent).toContain('Dołącz');
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('an icon-only button is named by its aria-label', () => {
    const button = render(<Button icon="x" aria-label="Zamknij" />);
    expect(button.getAttribute('aria-label')).toBe('Zamknij');
    expect(button.querySelector('svg')).not.toBeNull();
  });

  it('a toggle tells its state with aria-pressed', () => {
    const button = render(<Button variant="inverse" icon="maximize" aria-label="Pełny ekran" pressed />);
    expect(button.getAttribute('aria-pressed')).toBe('true');
  });
});
