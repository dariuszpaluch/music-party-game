/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { DEFAULT_SETTINGS } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { mount } from '../../testing/mount';
import { makePhoneView } from '../../testing/viewFixtures';
import { loadOrReloadOnce } from './loadOrReloadOnce';
import { PhoneHostArea } from './PhoneHostArea';

const LOST = new Error('the file is gone');

jest.mock('./PhoneHostWindows', () => {
  throw new Error('the file is gone');
});

describe('a part of the build that does not load', () => {
  const realReportError = globalThis.reportError;
  const reportError = jest.fn();
  const reload = jest.fn();

  beforeEach(() => {
    sessionStorage.clear();
    globalThis.reportError = reportError;
  });
  afterEach(() => {
    jest.restoreAllMocks();
    globalThis.reportError = realReportError;
  });

  const loadFails = () => loadOrReloadOnce(() => Promise.reject(LOST), reload);

  it('reloads the page once and reports each error', async () => {
    expect(await loadFails()).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);

    expect(await loadFails()).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(reportError.mock.calls).toEqual([[LOST], [LOST]]);
  });

  it('can reload again after a good load', async () => {
    await loadFails();
    expect(await loadOrReloadOnce(async () => 'windows', reload)).toBe('windows');
    await loadFails();

    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('does not reload when sessionStorage is blocked', async () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });

    expect(await loadFails()).toBeNull();
    expect(reload).not.toHaveBeenCalled();
  });

  it('leaves the screen of the player on the phone of the Phone host during an Intro', async () => {
    await loadFails();
    reportError.mockClear();
    const screen = mount(null);

    await act(async () =>
      screen.rerender(
        <PhoneHostArea
          t={DICTIONARY.pl}
          view={{
            ...makePhoneView({}),
            phase: 'lobby',
            table: null,
            selection: null,
            phoneHost: {
              settings: DEFAULT_SETTINGS,
              hostDataVersions: { collections: 'v1', music: 'v1' },
              introId: 'intro-1',
            },
          }}
          playerKey="key-1"
        >
          <p data-testid="player-screen" />
        </PhoneHostArea>,
      ),
    );

    expect(reportError).toHaveBeenCalledTimes(1);
    expect(screen.byTestId('player-screen')).not.toBeNull();
    expect(screen.byTestId('window-above-sheet')).toBeNull();
  });
});
