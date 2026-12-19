/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { PositionButton } from './PositionButton';

describe('PositionButton', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  it.each(['v', 'h'] as const)('shows the tag above a %s position', (dir) => {
    const container = document.createElement('div');
    document.body.append(container);
    act(() =>
      createRoot(container).render(
        <PositionButton dir={dir} tag="Kasia">
          Tutaj
        </PositionButton>,
      ),
    );
    expect(container.textContent).toContain('Kasia');
  });
});
