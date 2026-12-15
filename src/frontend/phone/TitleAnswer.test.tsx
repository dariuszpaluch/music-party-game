/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import { MAX_TOKENS } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { TypeScreen } from './TitleAnswer';

const t = DICTIONARY.pl;

/** Renders the type screen with the given tokens in a fresh container. */
const show = (tokens: number): HTMLElement => {
  const host = document.createElement('div');
  document.body.append(host);
  act(() =>
    createRoot(host).render(<TypeScreen t={t} token="seat" gap={1} turnKey="1-p1" clock={null} tokens={tokens} />),
  );
  return host;
};

beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));

describe('TypeScreen', () => {
  it('shows the token bonus line below the cap and hides it at the cap', () => {
    expect(show(MAX_TOKENS - 1).textContent).toContain(t.typeSub);
    expect(show(MAX_TOKENS).textContent).not.toContain(t.typeSub);
  });

  it('focuses the title field on mount without scrolling', () => {
    const focus = jest.spyOn(HTMLInputElement.prototype, 'focus');
    const host = show(0);
    const field = host.querySelector('[data-testid="answer-title"]');
    expect(document.activeElement).toBe(field);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
  });
});
