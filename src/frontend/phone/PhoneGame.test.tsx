/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import type { AnswerView } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { ICONS } from '../shared/lucide';
import { AnswerResult } from './PhoneGame';

const t = DICTIONARY.pl;
const EMPTY: AnswerView = { title: '', artist: '', mode: 'type', verdict: 'pending', tokenGranted: false };

/** Renders the answer row and returns the container. */
const render = (answer: Partial<AnswerView>): HTMLElement => {
  const host = document.createElement('div');
  act(() => createRoot(host).render(<AnswerResult t={t} answer={{ ...EMPTY, ...answer }} />));
  return host;
};
const row = (host: HTMLElement) => host.querySelector('[data-testid="phone-answer"]');
/** The inner markup of the row's icon, to tell the Lucide icon apart. */
const icon = (host: HTMLElement) => row(host)?.querySelector('svg')?.innerHTML;
/** A Lucide icon as the DOM writes it back (`<path></path>`, not `<path />`). */
const markup = (name: keyof typeof ICONS): string => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.innerHTML = ICONS[name];
  return svg.innerHTML;
};

describe('AnswerResult', () => {
  it('hides an empty typed answer while the host decides and after a "Nie"', () => {
    expect(row(render({}))).toBeNull();
    expect(row(render({ verdict: 'none' }))).toBeNull();
  });

  it('shows an empty answer once the host gives the token, with the token won', () => {
    const host = render({ verdict: 'given', tokenGranted: true });

    expect(row(host)?.getAttribute('data-verdict')).toBe('given');
    expect(icon(host)).toBe(markup('check'));
    expect(host.querySelector('[data-testid="phone-token-won"]')?.textContent).toContain(t.answerTokenWon);
  });

  it('shows a spoken answer and a typed one while the host decides, with an hourglass, not a red X', () => {
    for (const answer of [{ mode: 'voice' as const }, { title: 'Wonderwall' }]) {
      const host = render(answer);
      expect(row(host)?.textContent).toContain(t.answerPending);
      expect(icon(host)).toBe(markup('hourglass'));
    }
  });

  it('shows a typed answer the host refused with the red X', () => {
    expect(icon(render({ title: 'Wonderwall', verdict: 'none' }))).toBe(markup('x'));
  });
});
