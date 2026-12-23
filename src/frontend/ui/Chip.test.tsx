/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import { mount } from '../testing/mount';
import { Chip } from './Chip';

describe('Chip', () => {
  it('is a span that passes native span props through', () => {
    const { container } = mount(
      <Chip id="c" title="tip" data-testid="chip">
        Runda 2
      </Chip>,
    );
    const chip = container.querySelector('span')!;
    expect(chip.id).toBe('c');
    expect(chip.title).toBe('tip');
    expect(chip.dataset.testid).toBe('chip');
    expect(container.querySelector('button')).toBeNull();
  });

  it('with onClick it is a button that gets the click event and native button props', () => {
    const onClick = jest.fn();
    const { container, rerender } = mount(
      <Chip onClick={onClick} disabled data-testid="chip">
        niepewny
      </Chip>,
    );
    const button = container.querySelector('button')!;
    expect(button.dataset.testid).toBe('chip');
    expect(button.disabled).toBe(true);
    rerender(<Chip onClick={onClick}>niepewny</Chip>);
    act(() => container.querySelector('button')!.click());
    expect(onClick).toHaveBeenCalledWith(expect.objectContaining({ type: 'click' }));
  });
});
