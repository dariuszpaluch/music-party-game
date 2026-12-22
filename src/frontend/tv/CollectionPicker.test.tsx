/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { CollectionPicker } from './CollectionPicker';

describe('CollectionPicker', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  it('shows no group of Collections when there is none', () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const status = { folderFound: false, collections: [], picked: [], deckSize: 0, skipped: 0 };

    act(() =>
      root.render(
        <CollectionPicker
          collections={{ status, failed: false, saving: false, pick: jest.fn() }}
          onSongs={jest.fn()}
        />,
      ),
    );

    expect(container.querySelector('[role="group"]')).toBeNull();
    expect(container.querySelector('[data-testid="collections-problem"]')).not.toBeNull();
    act(() => root.unmount());
  });
});
