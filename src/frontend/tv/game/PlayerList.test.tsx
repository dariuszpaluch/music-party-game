/**
 * @jest-environment jsdom
 */

import { mount, type Mounted } from '../../testing/mount';
import { makeTable, makeTimeline, makeTurn, makeTvPlayer } from '../../testing/viewFixtures';
import { PlayerList } from './PlayerList';

const cards = (count: number) => makeTimeline(Array<number>(count).fill(1980));

const PLAYERS = [
  makeTvPlayer({ id: 'p1', name: 'Ola', timeline: cards(7), tokens: 3 }),
  makeTvPlayer({ id: 'p2', name: 'Kasia', timeline: cards(3), tokens: 2 }),
  makeTvPlayer({ id: 'p3', name: 'Tomek', timeline: cards(4), tokens: 1 }),
  makeTvPlayer({ id: 'p4', name: 'Marta', timeline: cards(4), tokens: 2 }),
];

const TABLE = makeTable({
  target: 10,
  order: ['p3', 'p4', 'p2', 'p1'],
  turnSkip: [],
  turn: makeTurn({ playerId: 'p2' }),
});

let screen: Mounted;

describe('PlayerList', () => {
  beforeEach(() => {
    screen = mount(<PlayerList active={PLAYERS[1]} players={PLAYERS} table={TABLE} nextId="p1" />);
  });

  const rows = (): HTMLElement[] => [...screen.container.querySelectorAll<HTMLElement>('[data-testid="tv-player"]')];
  const textsOf = (selector: string): (string | undefined)[] =>
    rows().map((row) => row.querySelector(selector)?.textContent ?? undefined);

  it('lists the players in turn order, with the number of each turn', () => {
    expect(textsOf('.name')).toEqual(['Tomek', 'Marta', 'Kasia', 'Ola']);
    expect(textsOf('.turn')).toEqual(['1', '2', '3', '4']);
  });

  it('shows the place of each player by cards, then Tokens', () => {
    expect(textsOf('[data-testid="tv-place"]')).toEqual(['#3', '#2', '#4', '#1']);
    expect(rows().map((row) => row.dataset.place)).toEqual(['3', '2', '4', '1']);
  });

  it('marks only the player of the next Turn', () => {
    expect(textsOf('[data-testid="tv-next"]')).toEqual([undefined, undefined, undefined, 'następny']);
  });

  it('tags only the player who waits for the next Round', () => {
    screen.rerender(
      <PlayerList active={PLAYERS[1]} players={PLAYERS} table={{ ...TABLE, turnSkip: ['p4'] }} nextId="p1" />,
    );

    expect(textsOf('[data-testid="tv-turn-skip"]')).toEqual([undefined, 'od następnej rundy', undefined, undefined]);
  });

  it('says how many cards win', () => {
    expect(screen.byTestId('players-goal')?.textContent).toBe('kolejność tur · do wygranej 10');
  });
});
