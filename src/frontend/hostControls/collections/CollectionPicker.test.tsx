/**
 * @jest-environment jsdom
 */

import { DICTIONARY } from '../../shared/i18n';
import { mount } from '../../testing/mount';
import { HostControlsContext } from '../hostControls';
import { CollectionPicker } from './CollectionPicker';

describe('CollectionPicker', () => {
  it('shows no group of Collections when there is none', () => {
    const status = {
      folderFound: false,
      collections: [],
      picked: [],
      deckSize: 0,
      isSpotifyNeeded: false,
      skipped: 0,
    };

    const { container, byTestId } = mount(
      <HostControlsContext.Provider value={{ t: DICTIONARY.pl, sender: 'tv', game: null }}>
        <CollectionPicker
          collections={{
            status,
            hasFailed: false,
            isSaving: false,
            pick: jest.fn(),
            load: jest.fn(),
          }}
        />
      </HostControlsContext.Provider>,
    );

    expect(container.querySelector('[role="group"]')).toBeNull();
    expect(byTestId('collections-problem')).not.toBeNull();
  });
});
