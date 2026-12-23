/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { TableView, TvPlayer } from '../../../shared/game';
import { PlayerList } from './PlayerList';

const playerWith = ({
  id,
  name,
  cardCount,
  tokens,
}: Pick<TvPlayer, 'id' | 'name' | 'tokens'> & { cardCount: number }): TvPlayer => ({
  id,
  name,
  color: '#fff',
  avatar: 'avatar-1',
  phone: true,
  tokens,
  timeline: Array.from({ length: cardCount }, () => ({ title: 'Song', artist: 'Band', year: 1980 })),
  stats: { steals: 0, right: 0 },
  canSkipSong: false,
  canTrade: false,
  canSteal: false,
  away: false,
});

const PLAYERS = [
  playerWith({ id: 'p1', name: 'Ola', cardCount: 7, tokens: 3 }),
  playerWith({ id: 'p2', name: 'Kasia', cardCount: 3, tokens: 2 }),
  playerWith({ id: 'p3', name: 'Tomek', cardCount: 4, tokens: 1 }),
  playerWith({ id: 'p4', name: 'Marta', cardCount: 4, tokens: 2 }),
];

const TABLE: TableView = {
  paused: false,
  turnSkip: [],
  round: 4,
  target: 10,
  order: ['p3', 'p4', 'p2', 'p1'],
  collections: [],
  turn: {
    playerId: 'p2',
    cardKey: 'card-1',
    step: 'placing',
    position: null,
    confirmedSelection: null,
    selection: null,
    steal: null,
    clock: null,
    ask: null,
    reveal: null,
  },
  trade: null,
  lastRound: false,
  tieBreak: null,
};

let container: HTMLDivElement;
let root: Root;

describe('PlayerList', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  beforeEach(() => {
    container = document.createElement('div');
    root = createRoot(container);
    act(() => root.render(<PlayerList active={PLAYERS[1]} players={PLAYERS} table={TABLE} nextId="p1" />));
  });

  afterEach(() => act(() => root.unmount()));

  const rows = (): HTMLElement[] => [...container.querySelectorAll<HTMLElement>('[data-testid="tv-player"]')];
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
    act(() =>
      root.render(
        <PlayerList active={PLAYERS[1]} players={PLAYERS} table={{ ...TABLE, turnSkip: ['p4'] }} nextId="p1" />,
      ),
    );

    expect(textsOf('[data-testid="tv-turn-skip"]')).toEqual([undefined, 'od następnej rundy', undefined, undefined]);
  });

  it('says how many cards win', () => {
    expect(container.querySelector('[data-testid="players-goal"]')?.textContent).toBe('kolejność tur · do wygranej 10');
  });
});
