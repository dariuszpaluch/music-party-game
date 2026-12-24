/**
 * @jest-environment jsdom
 */

import { MAX_TOKENS } from '../../../shared/game';
import { DICTIONARY } from '../../shared/i18n';
import { mount, type Mounted } from '../../testing/mount';
import { PlayerKeyContext } from '../usePlayerActions';
import { TypeScreen } from './TypeScreen';

const t = DICTIONARY.pl;

const show = (tokens: number): Mounted =>
  mount(
    <PlayerKeyContext.Provider value="key-1">
      <TypeScreen t={t} position={1} cardKey="card-1" clock={null} tokens={tokens} />
    </PlayerKeyContext.Provider>,
  );

describe('TypeScreen', () => {
  it('shows the token bonus line below the cap and hides it at the cap', () => {
    expect(show(MAX_TOKENS - 1).container.textContent).toContain(t.typeSub);
    expect(show(MAX_TOKENS).container.textContent).not.toContain(t.typeSub);
  });

  it('focuses the title field on mount without scrolling', () => {
    const focus = jest.spyOn(HTMLInputElement.prototype, 'focus');
    const field = show(0).byTestId('answer-title');
    expect(document.activeElement).toBe(field);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
  });
});
