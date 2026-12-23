/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DICTIONARY } from '../../shared/i18n';
import { mount, type Mounted, typeInto } from '../../testing/mount';
import { createHostSender } from '../hostActions';
import { HostControlsContext } from '../hostControls';
import { PlayersDialog } from './PlayersDialog';

const sender = createHostSender({ base: '/api/host', headers: {} });
const fetchMock = jest.fn<Promise<unknown>, [url: string, init?: RequestInit]>();
let screen: Mounted;

const nameField = (): HTMLInputElement => screen.byTestId<HTMLInputElement>('add-player-name')!;

const addPlayer = async (name: string): Promise<void> => {
  typeInto(nameField(), name);
  await act(async () => screen.byTestId('add-player')!.click());
};

beforeEach(() => {
  fetchMock.mockReset();
  Object.assign(globalThis, { fetch: fetchMock });
  screen = mount(
    <HostControlsContext.Provider value={{ t: DICTIONARY.pl, sender }}>
      <PlayersDialog players={[]} table={null} onClose={() => undefined} />
    </HostControlsContext.Provider>,
  );
});

describe('PlayersDialog', () => {
  it('sends the typed name of a new player once, and empties the field', async () => {
    fetchMock.mockResolvedValue({ ok: true });

    await addPlayer('Wnuczek');

    expect(fetchMock.mock.calls).toEqual([
      ['/api/host/players', expect.objectContaining({ method: 'POST', body: '{"name":"Wnuczek"}' })],
    ]);
    expect(nameField().value).toBe('');
    expect(screen.container.querySelector('[role="alert"]')).toBeNull();
  });

  it('says why the server refused the name, and keeps the name in the field', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'name-taken' }),
    });

    await addPlayer('Babcia');

    expect(screen.container.querySelector('[role="alert"]')?.textContent).toBe(
      'To imię jest już zajęte. Dodaj na przykład pierwszą literę nazwiska.',
    );
    expect(nameField().value).toBe('Babcia');
  });
});
