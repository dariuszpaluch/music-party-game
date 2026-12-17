/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { Modal } from './Modal';

let container: HTMLDivElement;
let root: Root;

describe('Modal', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

    // jsdom has no modal dialogs; the component only needs the call to exist
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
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

  it('closes only the inner window when a nested dialog closes (Esc)', () => {
    const closeOuter = jest.fn();
    const closeInner = jest.fn();
    act(() =>
      root.render(
        <Modal title="Ustawienia" testId="outer" onClose={closeOuter}>
          <Modal title="Lista piosenek" testId="inner" onClose={closeInner}>
            <p>songs</p>
          </Modal>
        </Modal>,
      ),
    );

    act(() => {
      container.querySelector('[data-testid="inner"]')!.dispatchEvent(new Event('close'));
    });
    expect(closeInner).toHaveBeenCalledTimes(1);
    expect(closeOuter).not.toHaveBeenCalled();

    act(() => {
      container.querySelector('[data-testid="outer"]')!.dispatchEvent(new Event('close'));
    });
    expect(closeOuter).toHaveBeenCalledTimes(1);
  });
});
