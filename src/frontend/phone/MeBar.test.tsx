/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { PublicPlayer } from '../../shared/game';
import { DICTIONARY } from '../shared/i18n';
import { MeBar } from './MeBar';

const ME: PublicPlayer = {
  id: 'Ola',
  name: 'Ola',
  color: '#33c0e4',
  avatar: 'avatar-1',
  phone: true,
  tokens: 2,
  timeline: [1967, 1988, 2008, 2016].map((year) => ({ year, title: 'T', artist: 'A' })),
  stats: { steals: 0, right: 0 },
};

let host: HTMLElement;
let root: Root;

beforeAll(() => Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }));
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('MeBar', () => {
  it('shows my name and card count, and tells a screen reader my cards and tokens', () => {
    act(() => root.render(<MeBar t={DICTIONARY.pl} me={ME} onOpen={jest.fn()} />));
    const bar = host.querySelector('[data-testid="me-bar"]');

    expect(bar?.textContent).toContain('Ola');
    expect(bar?.textContent).toContain('4');
    expect(bar?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Masz 4 karty i 2 z 5 żetonów');
  });

  it('opens my timeline on a tap and gives the button to the caller, for the focus later', () => {
    const onOpen = jest.fn();
    act(() =>
      root.render(<MeBar t={DICTIONARY.pl} me={{ ...ME, timeline: ME.timeline.slice(0, 1) }} onOpen={onOpen} />),
    );
    const bar = host.querySelector<HTMLButtonElement>('[data-testid="me-bar"]');

    act(() => bar?.click());

    expect(onOpen).toHaveBeenCalledWith(bar);
    expect(bar?.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Masz 1 kartę i 2 z 5 żetonów');
  });
});
