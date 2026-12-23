/**
 * @jest-environment jsdom
 */
import { mount } from '../testing/mount';
import { Tokens } from './Tokens';

describe('Tokens', () => {
  it('names the count and the maximum', () => {
    const { container } = mount(<Tokens count={2} max={5} />);
    expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('2 z 5 żetonów');
  });

  it('never says more tokens than the maximum', () => {
    const { container } = mount(<Tokens count={7} max={5} />);
    expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('5 z 5 żetonów');
  });
});
