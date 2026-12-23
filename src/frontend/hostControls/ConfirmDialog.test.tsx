/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { DICTIONARY } from '../shared/i18n';
import { ConfirmDialog } from './ConfirmDialog';
import { createHostSender } from './hostActions';
import { HostControlsContext } from './hostControls';

const controls = { t: DICTIONARY.pl, sender: createHostSender({ base: '', headers: {} }) };

let container: HTMLDivElement;
let root: Root;

describe('ConfirmDialog', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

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

  const render = (onConfirm = jest.fn(), onCancel = jest.fn(), busy = false): void =>
    act(() =>
      root.render(
        <HostControlsContext.Provider value={controls}>
          <ConfirmDialog
            title="Cofnąć: ruch?"
            lead="Gra wróci."
            busy={busy}
            onConfirm={onConfirm}
            onCancel={onCancel}
          />
        </HostControlsContext.Provider>,
      ),
    );

  it('names the question and runs "Tak" and "Anuluj" with the shared buttons', () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    render(onConfirm, onCancel);
    expect(container.querySelector('dialog')?.getAttribute('aria-labelledby')).toBeTruthy();
    expect(container.querySelector('h2')?.textContent).toBe('Cofnąć: ruch?');
    const yes = container.querySelector<HTMLButtonElement>('[data-testid="confirm-yes"]');
    const no = container.querySelector<HTMLButtonElement>('[data-testid="confirm-no"]');
    expect(yes?.textContent).toBe('Tak');
    expect(no?.textContent).toBe('Anuluj');
    act(() => yes?.click());
    act(() => no?.click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('disables "Tak" while the action runs', () => {
    render(jest.fn(), jest.fn(), true);
    expect(container.querySelector<HTMLButtonElement>('[data-testid="confirm-yes"]')?.disabled).toBe(true);
  });
});
