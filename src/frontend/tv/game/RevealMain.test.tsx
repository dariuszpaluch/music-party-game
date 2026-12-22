/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import type { RevealView, TableView, TvPlayer } from '../../../shared/game';
import { rowActionsOf, type HostPlay } from './HostPlayPanel';
import { RevealMain } from './RevealMain';

const guest: TvPlayer = {
  id: 'p1',
  name: 'Babcia',
  color: '#fff',
  avatar: 'avatar-1',
  phone: false,
  tokens: 3,
  timeline: [{ title: 'Song', artist: 'Band', year: 1980 }],
  stats: { steals: 0, right: 0 },
  canSkipSong: false,
  canTrade: true,
  canSteal: false,
  away: false,
};
const thief: TvPlayer = { ...guest, id: 'p2', name: 'Ola', phone: true };
const RIGHT: RevealView = {
  turnId: 't1',
  card: { title: 'Song', artist: 'Band', year: 1980 },
  cover: null,
  outcome: 'right',
  answer: null,
  steals: [],
  stolenBy: null,
};
const table: TableView = {
  paused: false,
  turnSkip: [],
  round: 1,
  target: 10,
  order: ['p1', 'p2'],
  collections: [],
  turn: {
    playerId: 'p1',
    cardKey: 'card-1',
    step: 'revealed',
    position: 0,
    confirmedSelection: null,
    selection: null,
    steal: null,
    clock: null,
    ask: null,
    reveal: RIGHT,
  },
  trade: null,
  lastRound: false,
  tieBreak: null,
};

describe('RevealMain', () => {
  let host: HTMLElement;
  let root: Root;

  const show = (active: TvPlayer, reveal: Partial<RevealView> = {}, sent: HostPlay['act'] = jest.fn()): void =>
    act(() =>
      root.render(
        <RevealMain
          active={active}
          players={[active, thief]}
          table={table}
          nextId="p2"
          position={0}
          reveal={{ ...RIGHT, ...reveal }}
          spotifyId={null}
          onJudge={() => undefined}
          judging={false}
          rowActions={(player) => rowActionsOf(player, { busy: false, act: sent })}
        />,
      ),
    );

  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });
  beforeEach(() => {
    host = document.createElement('div');
    root = createRoot(host);
  });
  afterEach(() => act(() => root.unmount()));

  it.each<{ name: string; reveal: Partial<RevealView> }>([
    { name: 'right', reveal: {} },
    { name: 'wrong', reveal: { outcome: 'wrong' } },
    {
      name: 'stolen',
      reveal: { outcome: 'wrong', stolenBy: 'p2', steals: [{ playerId: 'p2', position: 1 }] },
    },
    { name: 'time over', reveal: { outcome: 'timeout' } },
    {
      name: 'an open Verdict',
      reveal: { answer: { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false } },
    },
  ])('lets the host trade for the active Phoneless player: $name', ({ reveal }) => {
    const sent = jest.fn();
    show(guest, reveal, sent);

    act(() => host.querySelector<HTMLElement>('[data-player-id="p1"] [data-testid="row-trade"]')?.click());

    expect(sent.mock.calls).toEqual([[{ name: 'hostTrade', playerId: 'p1' }]]);
  });

  it('shows no Trade button on the row of a Phoneless player who cannot trade', () => {
    show({ ...guest, canTrade: false });

    expect(host.querySelector('[data-player-id="p1"]')).not.toBeNull();
    expect(host.querySelector('[data-player-id="p1"] [data-testid="row-trade"]')).toBeNull();
  });
});
