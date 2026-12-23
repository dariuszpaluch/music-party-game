/**
 * @jest-environment jsdom
 */
import { HostControlsContext } from '../hostControls/hostControls';
import { DICTIONARY } from '../shared/i18n';
import { mount } from '../testing/mount';
import { NO_GAME } from '../testing/viewFixtures';
import { useTvHostActions } from './useTvHostActions';

describe('useTvHostActions', () => {
  it('throws on the phone of the Phone host', () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const Probe = () => {
      useTvHostActions();

      return null;
    };

    expect(() =>
      mount(
        <HostControlsContext.Provider value={{ ...NO_GAME, t: DICTIONARY.pl, sender: 'phoneHost', playerKey: 'key-1' }}>
          <Probe />
        </HostControlsContext.Provider>,
      ),
    ).toThrow('Only the TV');
    consoleError.mockRestore();
  });
});
