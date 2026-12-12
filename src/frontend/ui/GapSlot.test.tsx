/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { GapSlot } from './GapSlot';

describe('GapSlot', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  it.each(['v', 'h'] as const)('shows the tag above a %s slot', (dir) => {
    const container = document.createElement('div');
    document.body.append(container);
    act(() =>
      createRoot(container).render(
        <GapSlot dir={dir} tag="Kasia">
          Tutaj
        </GapSlot>,
      ),
    );
    expect(container.textContent).toContain('Kasia');
  });
});
