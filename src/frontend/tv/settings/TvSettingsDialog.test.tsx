/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DEFAULT_SETTINGS } from '../../../shared/game';
import { HostControlsContext } from '../../hostControls/hostControls';
import { DICTIONARY } from '../../shared/i18n';
import { mount } from '../../testing/mount';
import { makePlayer } from '../../testing/viewFixtures';
import type { useMusic } from '../useMusic';
import { TvSettingsDialog } from './TvSettingsDialog';

const SETTINGS_ROUTE = '/api/host/game/settings';
const t = DICTIONARY.pl;
const music: ReturnType<typeof useMusic> = {
  status: undefined,
  problem: null,
  actionProblem: null,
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

beforeEach(() => {
  fetchMock.mockClear();
  Object.assign(globalThis, { fetch: fetchMock });
});

describe('TvSettingsDialog', () => {
  it('shows the refusal of a settings change', async () => {
    const { container, byTestId } = mount(
      <HostControlsContext.Provider value={{ t, sender: 'tv', game: null }}>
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
    );

    const voice = [...container.querySelectorAll<HTMLElement>('[role="radio"]')].find(
      ({ textContent }) => textContent === t.answerModes.voice,
    );
    await act(async () => voice?.click());

    const settingsCalls = fetchMock.mock.calls.filter(([url]) => url === SETTINGS_ROUTE);
    expect(settingsCalls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([{ answerMode: 'voice' }]);
    expect(byTestId('game-settings-problem')?.textContent).toBe(t.gameErrors['already-started']);
  });

  it('chooses the Phone host among the players with a phone, and "Nikt" clears the choice', async () => {
    const { byTestId } = mount(
      <HostControlsContext.Provider value={{ t, sender: 'tv', game: null }}>
        <TvSettingsDialog
          variant="game"
          settings={{ ...DEFAULT_SETTINGS, phoneHost: 'Ola' }}
          music={music}
          players={[
            makePlayer({ id: 'Ola', phone: true }),
            makePlayer({ id: 'Babcia', phone: false }),
            makePlayer({ id: 'Kasia', phone: true }),
          ]}
          table={null}
          onClose={() => undefined}
        />
      </HostControlsContext.Provider>,
    );
    const select = byTestId<HTMLSelectElement>('phone-host')!;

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

  it('has the volumes in a game without Spotify, with no Speaker choice and no word about the login', () => {
    const problem = 'not-connected';
    const status = {
      connected: false,
      speaker: null,
      revealVolume: 50,
      quietVolume: 25,
      devices: [],
      problem,
    } as const;
    const { byTestId } = mount(
      <HostControlsContext.Provider value={{ t, sender: 'tv', game: null }}>
        <TvSettingsDialog
          variant="game"
          settings={DEFAULT_SETTINGS}
          music={{ ...music, status: { ...status, devices: [] }, problem }}
          players={[]}
          table={null}
          onClose={() => undefined}
        />
      </HostControlsContext.Provider>,
    );

    expect(byTestId('quiet-volume')).not.toBeNull();
    expect(byTestId('reveal-volume')).not.toBeNull();
    expect(byTestId('speaker')).toBeNull();
    expect(byTestId('music-problem')).toBeNull();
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
    const { byTestId } = mount(
      <HostControlsContext.Provider value={{ t, sender: 'tv', game: null }}>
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
    );
    await act(async () => undefined);
    await act(async () => byTestId('years-show-unsure')!.click());

    const lists = fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/api/host/songs?'));
    expect([...new Set(lists)]).toEqual(['/api/host/songs?q=&collection=all&tab=unsure&limit=50']);
  });
});
