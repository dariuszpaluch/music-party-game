import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

export type Mounted = {
  container: HTMLElement;
  /** Renders into the same root, so the components keep their state. */
  rerender: (node: ReactNode) => void;
  /** Only for a test of what happens after the component goes away. A second call does nothing. */
  unmount: () => void;
  /** Looks only inside this mount. */
  byTestId: <T extends HTMLElement = HTMLElement>(testId: string) => T | null;
};

const openMounts = new Set<() => void>();

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute('open', '');
};

afterEach(() => openMounts.forEach((unmount) => unmount()));

/**
 * Renders `node` in a new container in the document. Every mount goes away after the test. This clean-up runs after an
 * `afterEach` inside a `describe`, and before an `afterEach` at the top level of the test file.
 */
export const mount = (node: ReactNode): Mounted => {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const rerender = (next: ReactNode): void => act(() => root.render(next));

  const unmount = (): void => {
    openMounts.delete(unmount);
    act(() => root.unmount());
    container.remove();
  };

  openMounts.add(unmount);
  rerender(node);

  return {
    container,
    rerender,
    unmount,
    byTestId: (testId) => container.querySelector(`[data-testid="${testId}"]`),
  };
};

/**
 * Replaces the whole value of the field with one input event. It uses the native setter, because React does not report a
 * change made with `field.value`.
 */
export const typeInto = (field: HTMLInputElement, value: string): void =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
