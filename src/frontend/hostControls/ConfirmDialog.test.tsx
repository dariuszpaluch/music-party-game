/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DICTIONARY } from '../shared/i18n';
import { mount, type Mounted } from '../testing/mount';
import { ConfirmDialog } from './ConfirmDialog';
import { createHostSender } from './hostActions';
import { HostControlsContext } from './hostControls';

const controls = { t: DICTIONARY.pl, sender: createHostSender({ base: '', headers: {} }) };

describe('ConfirmDialog', () => {
  const render = (onConfirm = jest.fn(), onCancel = jest.fn(), busy = false): Mounted =>
    mount(
      <HostControlsContext.Provider value={controls}>
        <ConfirmDialog title="Cofnąć: ruch?" lead="Gra wróci." busy={busy} onConfirm={onConfirm} onCancel={onCancel} />
      </HostControlsContext.Provider>,
    );

  it('names the question and runs "Tak" and "Anuluj" with the shared buttons', () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    const { container, byTestId } = render(onConfirm, onCancel);
    expect(container.querySelector('dialog')?.getAttribute('aria-labelledby')).toBeTruthy();
    expect(container.querySelector('h2')?.textContent).toBe('Cofnąć: ruch?');
    const yes = byTestId('confirm-yes');
    const no = byTestId('confirm-no');
    expect(yes?.textContent).toBe('Tak');
    expect(no?.textContent).toBe('Anuluj');
    act(() => yes?.click());
    act(() => no?.click());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('disables "Tak" while the action runs', () => {
    const { byTestId } = render(jest.fn(), jest.fn(), true);
    expect(byTestId<HTMLButtonElement>('confirm-yes')?.disabled).toBe(true);
  });
});
