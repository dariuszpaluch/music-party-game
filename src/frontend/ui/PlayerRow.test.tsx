/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { PublicPlayer } from '../../shared/game';
import { PlayerRow } from './PlayerRow';

const ola: PublicPlayer = {
  id: 'p1',
  name: 'Ola',
  color: '#33C0E4',
  avatar: 'ola',
  phone: true,
  tokens: 3,
  timeline: [
    { title: 'A', artist: 'B', year: 1990 },
    { title: 'C', artist: 'D', year: 2001 },
  ],
  stats: { steals: 0, right: 0 },
};

let container: HTMLDivElement;
let root: Root;

describe('PlayerRow', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('shows the name, the place, the tokens and the cards, without tags', () => {
    act(() => root.render(<PlayerRow player={ola} place={2} />));
    expect(container.textContent).toContain('Ola');
    expect(container.textContent).toContain('#2');
    expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('3 z 5 żetonów');
    expect(container.textContent).toContain('2karty');
    expect(container.textContent).not.toContain('następny');
  });

  it('shows the tag of the player who plays next', () => {
    act(() => root.render(<PlayerRow player={ola} place={1} next />));
    expect(container.textContent).toContain('następny');
  });

  it('shows the steal tag with the years the player steals', () => {
    act(() => root.render(<PlayerRow player={ola} place={1} steal="kradnie 1983–1992" />));
    expect(container.textContent).toContain('kradnie 1983–1992');
  });

  it('speaks the language it is given', () => {
    act(() => root.render(<PlayerRow player={ola} place={1} next lang="en" />));
    expect(container.textContent).toContain('next');
    expect(container.textContent).toContain('2cards');
  });
});
