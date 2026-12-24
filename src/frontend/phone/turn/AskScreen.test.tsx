/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DICTIONARY } from '../../shared/i18n';
import { mount, type Mounted } from '../../testing/mount';
import { AskScreen } from './AskScreen';

const t = DICTIONARY.pl;

const render = (busy = false): Mounted & { onNo: jest.Mock; onYes: jest.Mock } => {
  const onNo = jest.fn();
  const onYes = jest.fn();
  const mounted = mount(
    <AskScreen
      t={t}
      chip={t.tradeChip}
      title={t.tradeAsk}
      lead={t.tradeAskLead}
      busy={busy}
      onNo={onNo}
      onYes={onYes}
    />,
  );

  return { ...mounted, onNo, onYes };
};

describe('AskScreen', () => {
  it('asks the question with its chip and lead, named for a screen reader', () => {
    const ask = render().container.querySelector('[role="alertdialog"]');

    expect(ask?.textContent).toContain('3 żetony → 1 karta');
    expect(ask?.textContent).toContain('Nowa karta sama trafi w dobre miejsce na twojej osi.');
    expect(document.getElementById(ask!.getAttribute('aria-labelledby')!)?.textContent).toBe(
      'Wymienić 3 żetony na kartę?',
    );
  });

  it('answers NIE and TAK with the two big buttons', () => {
    const { byTestId, onNo, onYes } = render();

    act(() => byTestId('ask-no')!.click());
    expect(onNo).toHaveBeenCalledTimes(1);
    expect(onYes).not.toHaveBeenCalled();

    act(() => byTestId('ask-yes')!.click());
    expect(onYes).toHaveBeenCalledTimes(1);
  });

  it('takes no second answer while the first one is on its way', () => {
    const { byTestId } = render(true);

    expect(byTestId<HTMLButtonElement>('ask-no')!.disabled).toBe(true);
    expect(byTestId<HTMLButtonElement>('ask-yes')!.disabled).toBe(true);
  });
});
