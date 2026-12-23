/**
 * @jest-environment jsdom
 */
import { mount } from '../testing/mount';
import { Record as LedRecord } from './Record';

describe('Record tone', () => {
  it.each(['gold', 'silver', 'bronze', 'black'] as const)('the %s tone sets its class', (tone) => {
    const { container } = mount(<LedRecord tone={tone} />);
    expect(container.firstElementChild?.classList.contains(tone)).toBe(true);
  });
});
