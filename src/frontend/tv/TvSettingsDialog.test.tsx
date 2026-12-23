/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { DEFAULT_SETTINGS, type PublicPlayer } from '../../shared/game';
import { HostControlsContext } from '../hostControls/hostControls';
import { DICTIONARY } from '../shared/i18n';
import { tvHost } from './tvHost';
import { TvSettingsDialog } from './TvSettingsDialog';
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

describe('TvSettingsDialog', () => {
  it('shows the refusal of a settings change', async () => {
    act(() =>
      root.render(
        <HostControlsContext.Provider value={{ t, sender: tvHost }}>
          <TvSettingsDialog
            variant="lobby"
            target={10}
            settings={DEFAULT_SETTINGS}
            music={music}
            players={[]}
            table={null}
            onClose={() => undefined}
          />
        </HostControlsContext.Provider>,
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

  it('chooses the Phone host among the players with a phone, and "Nikt" clears the choice', async () => {
    const player = (id: string, phone: boolean): PublicPlayer => ({
      id,
      name: id,
      color: '#33c0e4',
      avatar: 'avatar-1',
      phone,
      tokens: 2,
      timeline: [],
      stats: { steals: 0, right: 0 },
    });
    act(() =>
      root.render(
        <HostControlsContext.Provider value={{ t, sender: tvHost }}>
          <TvSettingsDialog
            variant="game"
            paused={false}
            settings={{ ...DEFAULT_SETTINGS, phoneHost: 'Ola' }}
            music={music}
            players={[player('Ola', true), player('Babcia', false), player('Kasia', true)]}
            table={null}
            onClose={() => undefined}
          />
        </HostControlsContext.Provider>,
      ),
    );
    const select = host.querySelector<HTMLSelectElement>('[data-testid="phone-host"]')!;

    expect([...select.options].map(({ text }) => text)).toEqual([t.phoneHostNobody, 'Ola', 'Kasia']);
    expect(select.value).toBe('Ola');

    for (const value of ['Kasia', '']) {
      select.value = value;
      await act(async () => select.dispatchEvent(new Event('change', { bubbles: true })));
    }

    const settingsCalls = fetchMock.mock.calls.filter(([url]) => url === SETTINGS_ROUTE);
    expect(settingsCalls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { phoneHost: 'Kasia' },
      { phoneHost: null },
    ]);
  });

  it('opens the Unsure years of all Collections, the ones that it counts', async () => {
    const job = {
      running: false,
      done: 9,
      total: 13,
      left: 5,
      unsure: 1,
      stopped: null,
      current: null,
      provider: null,
      isRetrying: false,
      queued: [],
      run: { done: 0, left: 0 },
    };
    fetchMock.mockImplementation((url) =>
      url === '/api/host/years'
        ? Promise.resolve({ ok: true, json: async () => ({ job, ai: 'on' }) })
        : new Promise(() => undefined),
    );
    await act(async () =>
      root.render(
        <HostControlsContext.Provider value={{ t, sender: tvHost }}>
          <TvSettingsDialog
            variant="lobby"
            target={10}
            settings={DEFAULT_SETTINGS}
            music={music}
            players={[]}
            table={null}
            onClose={() => undefined}
          />
        </HostControlsContext.Provider>,
      ),
    );
    await act(async () => host.querySelector<HTMLElement>('[data-testid="years-show-unsure"]')!.click());

    const lists = fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/api/host/songs?'));
    expect([...new Set(lists)]).toEqual(['/api/host/songs?q=&collection=all&tab=unsure&limit=50']);
  });
});
