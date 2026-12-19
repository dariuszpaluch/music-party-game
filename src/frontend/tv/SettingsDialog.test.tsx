/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { DEFAULT_SETTINGS } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { SettingsDialog } from './SettingsDialog';
import type { useMusic } from './useMusic';

const SETTINGS_ROUTE = '/api/host/game/settings';
const t = DICTIONARY.pl;
const music: ReturnType<typeof useMusic> = {
  status: undefined,
  problem: null,
  pickSpeaker: async () => undefined,
  setRevealVolume: async () => undefined,
  setQuietVolume: async () => undefined,
  test: async () => undefined,
};
const fetchMock = jest.fn<Promise<unknown>, [url: string, init?: RequestInit]>((url) =>
  url === SETTINGS_ROUTE
    ? Promise.resolve({ ok: false, json: async () => ({ error: 'already-started' }) })
    : new Promise(() => undefined),
);
let host: HTMLDivElement;
let root: Root;

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
});
beforeEach(() => {
  fetchMock.mockClear();
  Object.assign(globalThis, { fetch: fetchMock });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('SettingsDialog', () => {
  it('shows the refusal of a settings change', async () => {
    act(() =>
      root.render(
        <SettingsDialog
          variant="lobby"
          target={10}
          settings={DEFAULT_SETTINGS}
          music={music}
          players={[]}
          table={null}
          onClose={() => undefined}
        />,
      ),
    );

    const voice = [...host.querySelectorAll<HTMLElement>('[role="radio"]')].find(
      ({ textContent }) => textContent === t.answerModes.voice,
    );
    await act(async () => voice?.click());

    const settingsCalls = fetchMock.mock.calls.filter(([url]) => url === SETTINGS_ROUTE);
    expect(settingsCalls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([{ answerMode: 'voice' }]);
    expect(host.querySelector('[data-testid="game-settings-problem"]')?.textContent).toBe(
      t.gameErrors['already-started'],
    );
  });
});
