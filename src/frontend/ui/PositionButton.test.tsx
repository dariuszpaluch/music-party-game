/**
 * @jest-environment jsdom
 */
import { mount } from '../testing/mount';
import { PositionButton } from './PositionButton';

describe('PositionButton', () => {
  it.each(['v', 'h'] as const)('shows the tag above a %s position', (dir) => {
    const { container } = mount(
      <PositionButton dir={dir} tag="Kasia">
        Tutaj
      </PositionButton>,
    );
    expect(container.textContent).toContain('Kasia');
  });
});
