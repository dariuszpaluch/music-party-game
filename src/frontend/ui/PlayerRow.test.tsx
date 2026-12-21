/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { PLAYER_COLORS, type PublicPlayer } from '../../shared/game';
import { PlayerRow } from './PlayerRow';

const ola: PublicPlayer = {
  id: 'p1',
  name: 'Ola',
  color: PLAYER_COLORS[0],
  avatar: 'avatar-2',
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

  it('says that an Away player does not respond, and nothing for any other player', () => {
    act(() => root.render(<PlayerRow player={ola} place={1} />));
    expect(container.querySelector('[data-testid="tv-away"]')).toBeNull();

    act(() => root.render(<PlayerRow player={ola} place={1} away />));
    expect(container.querySelector('[data-testid="tv-away"]')?.textContent).toBe('nie odpowiada');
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

  it('keeps the test ids of its parts', () => {
    act(() =>
      root.render(
        <PlayerRow
          player={ola}
          place={1}
          next
          steal="kradnie 1983–1992"
          gained="steal"
          onSteal={() => undefined}
          stealAction="can"
        />,
      ),
    );

    for (const id of ['tv-place', 'tv-next', 'tv-steal-tag', 'tv-card-gain', 'tv-card-count', 'row-steal']) {
      expect(container.querySelector(`[data-testid="${id}"]`)).not.toBeNull();
    }
  });

  it.each([
    ['can', false, false],
    ['on', false, true],
    ['off', true, false],
  ] as const)('the %s steal action sets disabled to %s and pressed to %s', (stealAction, disabled, pressed) => {
    act(() => root.render(<PlayerRow player={ola} place={1} stealAction={stealAction} onSteal={() => undefined} />));
    const button = container.querySelector<HTMLButtonElement>('[data-testid="row-steal"]')!;
    expect(button.disabled).toBe(disabled);
    expect(button.getAttribute('aria-pressed') === 'true').toBe(pressed);
  });

  it.each([
    ['steal', 'gainSteal', 'gainHit'],
    ['hit', 'gainHit', 'gainSteal'],
  ] as const)('a %s gain uses the %s tone (lime only for steals)', (gained, on, off) => {
    act(() => root.render(<PlayerRow player={ola} place={1} gained={gained} />));
    const row = container.firstElementChild!;
    expect(row.classList.contains(on)).toBe(true);
    expect(row.classList.contains(off)).toBe(false);
    expect(container.querySelector('[data-testid="tv-card-gain"]')).not.toBeNull();
  });

  it('has no gain tone without a gain', () => {
    act(() => root.render(<PlayerRow player={ola} place={1} />));
    expect(container.querySelector('.gainSteal, .gainHit')).toBeNull();
  });
});
