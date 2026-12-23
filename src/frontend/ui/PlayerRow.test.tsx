/**
 * @jest-environment jsdom
 */
import { PLAYER_COLORS, type PublicPlayer } from '../../shared/game';
import { mount } from '../testing/mount';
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

describe('PlayerRow', () => {
  it('shows the name, the place, the tokens and the cards, without tags', () => {
    const { container } = mount(<PlayerRow player={ola} place={2} />);
    expect(container.textContent).toContain('Ola');
    expect(container.textContent).toContain('#2');
    expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('3 z 5 żetonów');
    expect(container.textContent).toContain('2karty');
    expect(container.textContent).not.toContain('następny');
  });

  it('shows the tag of the player who plays next', () => {
    const { container } = mount(<PlayerRow player={ola} place={1} next />);
    expect(container.textContent).toContain('następny');
  });

  it('says that an Away player does not respond, and nothing for any other player', () => {
    const { byTestId, rerender } = mount(<PlayerRow player={ola} place={1} />);
    expect(byTestId('tv-away')).toBeNull();

    rerender(<PlayerRow player={ola} place={1} away />);
    expect(byTestId('tv-away')?.textContent).toBe('nie odpowiada');
  });

  it('shows the steal tag with the years the player steals', () => {
    const { container } = mount(<PlayerRow player={ola} place={1} steal="kradnie 1983–1992" />);
    expect(container.textContent).toContain('kradnie 1983–1992');
  });

  it('speaks the language it is given', () => {
    const { container } = mount(<PlayerRow player={ola} place={1} next lang="en" />);
    expect(container.textContent).toContain('next');
    expect(container.textContent).toContain('2cards');
  });

  it('keeps the test ids of its parts', () => {
    const { byTestId } = mount(
      <PlayerRow
        player={ola}
        place={1}
        next
        steal="kradnie 1983–1992"
        gained="steal"
        onSteal={() => undefined}
        stealAction="can"
      />,
    );

    for (const id of ['tv-place', 'tv-next', 'tv-steal-tag', 'tv-card-gain', 'tv-card-count', 'row-steal']) {
      expect(byTestId(id)).not.toBeNull();
    }
  });

  it.each([
    ['can', false, false],
    ['on', false, true],
    ['off', true, false],
  ] as const)('the %s steal action sets disabled to %s and pressed to %s', (stealAction, disabled, pressed) => {
    const { byTestId } = mount(
      <PlayerRow player={ola} place={1} stealAction={stealAction} onSteal={() => undefined} />,
    );
    const button = byTestId<HTMLButtonElement>('row-steal')!;
    expect(button.disabled).toBe(disabled);
    expect(button.getAttribute('aria-pressed') === 'true').toBe(pressed);
  });

  it.each([
    ['steal', 'gainSteal', 'gainHit'],
    ['hit', 'gainHit', 'gainSteal'],
  ] as const)('a %s gain uses the %s tone (lime only for steals)', (gained, on, off) => {
    const { container, byTestId } = mount(<PlayerRow player={ola} place={1} gained={gained} />);
    const row = container.firstElementChild!;
    expect(row.classList.contains(on)).toBe(true);
    expect(row.classList.contains(off)).toBe(false);
    expect(byTestId('tv-card-gain')).not.toBeNull();
  });

  it('has no gain tone without a gain', () => {
    const { container } = mount(<PlayerRow player={ola} place={1} />);
    expect(container.querySelector('.gainSteal, .gainHit')).toBeNull();
  });
});
