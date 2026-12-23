/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { DICTIONARY } from '../shared/i18n';
import { createHostSender } from './hostActions';
import { HostControlsContext } from './hostControls';
import { PlayersDialog } from './PlayersDialog';

const sender = createHostSender({ base: '/api/host', headers: {} });
const fetchMock = jest.fn<Promise<unknown>, [url: string, init?: RequestInit]>();
let host: HTMLDivElement;
let root: Root;

const nameField = (): HTMLInputElement => host.querySelector('[data-testid="add-player-name"]')!;

const addPlayer = async (name: string): Promise<void> => {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(nameField(), name);
    nameField().dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => host.querySelector<HTMLElement>('[data-testid="add-player"]')!.click());
};

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
});
beforeEach(() => {
  fetchMock.mockReset();
  Object.assign(globalThis, { fetch: fetchMock });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <HostControlsContext.Provider value={{ t: DICTIONARY.pl, sender }}>
        <PlayersDialog players={[]} table={null} onClose={() => undefined} />
      </HostControlsContext.Provider>,
    ),
  );
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('PlayersDialog', () => {
  it('sends the typed name of a new player once, and empties the field', async () => {
    fetchMock.mockResolvedValue({ ok: true });

    await addPlayer('Wnuczek');

    expect(fetchMock.mock.calls).toEqual([
      ['/api/host/players', expect.objectContaining({ method: 'POST', body: '{"name":"Wnuczek"}' })],
    ]);
    expect(nameField().value).toBe('');
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('says why the server refused the name, and keeps the name in the field', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'name-taken' }),
    });

    await addPlayer('Babcia');

    expect(host.querySelector('[role="alert"]')?.textContent).toBe(
      'To imię jest już zajęte. Dodaj na przykład pierwszą literę nazwiska.',
    );
    expect(nameField().value).toBe('Babcia');
  });
});
