/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { DICTIONARY } from '../shared/i18n';
import { AskScreen } from './AskScreen';

const t = DICTIONARY.pl;
let host: HTMLElement;
let root: Root;

beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

/** Renders the question with spies on both answers. */
const render = (busy = false): { onNo: jest.Mock; onYes: jest.Mock } => {
  const onNo = jest.fn();
  const onYes = jest.fn();
  act(() =>
    root.render(
      <AskScreen
        t={t}
        chip={t.tradeChip}
        title={t.tradeAsk}
        lead={t.tradeAskLead}
        busy={busy}
        onNo={onNo}
        onYes={onYes}
      />,
    ),
  );
  return { onNo, onYes };
};
const button = (id: string) => host.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;

describe('AskScreen', () => {
  it('asks the question with its chip and lead, named for a screen reader', () => {
    render();
    const ask = host.querySelector('[role="alertdialog"]');

    expect(ask?.textContent).toContain('3 żetony → 1 karta');
    expect(ask?.textContent).toContain('Nowa karta sama trafi w dobre miejsce na twojej osi.');
    expect(document.getElementById(ask!.getAttribute('aria-labelledby')!)?.textContent).toBe(
      'Wymienić 3 żetony na kartę?',
    );
  });

  it('answers NIE and TAK with the two big buttons', () => {
    const { onNo, onYes } = render();

    act(() => button('ask-no').click());
    expect(onNo).toHaveBeenCalledTimes(1);
    expect(onYes).not.toHaveBeenCalled();

    act(() => button('ask-yes').click());
    expect(onYes).toHaveBeenCalledTimes(1);
  });

  it('takes no second answer while the first one is on its way', () => {
    render(true);

    expect(button('ask-no').disabled).toBe(true);
    expect(button('ask-yes').disabled).toBe(true);
  });
});
