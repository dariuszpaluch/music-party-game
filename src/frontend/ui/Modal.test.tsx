/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { mount } from '../testing/mount';
import { Modal } from './Modal';

describe('Modal', () => {
  it('closes only the inner window when a nested dialog closes (Esc)', () => {
    const closeOuter = jest.fn();
    const closeInner = jest.fn();
    const { byTestId } = mount(
      <Modal title="Ustawienia" testId="outer" onClose={closeOuter}>
        <Modal title="Lista piosenek" testId="inner" onClose={closeInner}>
          <p>songs</p>
        </Modal>
      </Modal>,
    );

    act(() => {
      byTestId('inner')!.dispatchEvent(new Event('close'));
    });
    expect(closeInner).toHaveBeenCalledTimes(1);
    expect(closeOuter).not.toHaveBeenCalled();

    act(() => {
      byTestId('outer')!.dispatchEvent(new Event('close'));
    });
    expect(closeOuter).toHaveBeenCalledTimes(1);
  });
});
