/**
 * @jest-environment jsdom
 */

import { mount } from '../../testing/mount';
import { CollectionPicker } from './CollectionPicker';

describe('CollectionPicker', () => {
  it('shows no group of Collections when there is none', () => {
    const status = { folderFound: false, collections: [], picked: [], deckSize: 0, isSpotifyNeeded: false, skipped: 0 };

    const { container, byTestId } = mount(
      <CollectionPicker
        collections={{ status, failed: false, saving: false, pick: jest.fn(), load: jest.fn() }}
        onSongs={jest.fn()}
      />,
    );

    expect(container.querySelector('[role="group"]')).toBeNull();
    expect(byTestId('collections-problem')).not.toBeNull();
  });
});
