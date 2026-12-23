/**
 * @jest-environment jsdom
 */
import { mount } from '../testing/mount';
import { ClockRing } from './ClockRing';

describe('ClockRing', () => {
  it.each([
    [10_000, '10'],
    [6_200, '7'],
    [400, '1'],
    [0, '0'],
  ])('shows %i ms left as %s seconds', (leftMs, seconds) => {
    const { container } = mount(<ClockRing leftMs={leftMs} totalMs={10_000} tone="steal" />);
    expect(container.querySelector('[role="timer"]')?.textContent).toBe(seconds);
  });

  it('never shows less than 0 seconds', () => {
    const { container } = mount(<ClockRing leftMs={-1_500} totalMs={10_000} />);
    expect(container.querySelector('[role="timer"]')?.textContent).toBe('0');
  });

  it('draws no NaN when the full time is 0', () => {
    const { container } = mount(<ClockRing leftMs={0} totalMs={0} />);
    expect(container.innerHTML).not.toContain('NaN');
  });

  it('names the clock with the seconds and the unit', () => {
    const { container } = mount(<ClockRing leftMs={6_200} totalMs={10_000} />);
    expect(container.querySelector('[role="timer"]')?.getAttribute('aria-label')).toBe('7 s');
  });

  it.each([
    ['turn', 'turn'],
    ['title', 'title'],
    ['steal', 'steal'],
    ['miss', 'miss'],
  ] as const)('puts the %s tone on the ring', (tone, className) => {
    const { container } = mount(<ClockRing leftMs={5_000} totalMs={10_000} tone={tone} />);
    expect(container.firstElementChild?.className).toContain(className);
  });
});
