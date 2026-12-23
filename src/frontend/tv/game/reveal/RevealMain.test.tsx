/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { RevealView, TvPlayer } from '../../../../shared/game';
import { mount } from '../../../testing/mount';
import { makeReveal, makeTable, makeTimeline, makeTurn, makeTvPlayer } from '../../../testing/viewFixtures';
import { rowActionsOf } from '../turn/HostPlayPanel';
import { RevealMain } from './RevealMain';

const guest = makeTvPlayer({
  id: 'p1',
  name: 'Babcia',
  phone: false,
  tokens: 3,
  timeline: makeTimeline([1980]),
  canTrade: true,
});
const thief = makeTvPlayer({ ...guest, id: 'p2', name: 'Ola', phone: true });
const RIGHT = makeReveal({ card: { title: 'Song', artist: 'Band', year: 1980 }, outcome: 'right' });
const table = makeTable({
  order: ['p1', 'p2'],
  turn: makeTurn({ playerId: 'p1', step: 'revealed', position: 0, reveal: RIGHT }),
});

describe('RevealMain', () => {
  const show = (active: TvPlayer, reveal: Partial<RevealView> = {}, hostTrade = jest.fn()): HTMLElement =>
    mount(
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
        rowActions={(player) =>
          rowActionsOf(player, { sending: false, actions: { hostClaimSteal: jest.fn(), hostTrade } })
        }
      />,
    ).container;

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
    const hostTrade = jest.fn();
    const container = show(guest, reveal, hostTrade);

    act(() => container.querySelector<HTMLElement>('[data-player-id="p1"] [data-testid="row-trade"]')?.click());

    expect(hostTrade.mock.calls).toEqual([[{ playerId: 'p1' }]]);
  });

  it('shows no Trade button on the row of a Phoneless player who cannot trade', () => {
    const container = show({ ...guest, canTrade: false });

    expect(container.querySelector('[data-player-id="p1"]')).not.toBeNull();
    expect(container.querySelector('[data-player-id="p1"] [data-testid="row-trade"]')).toBeNull();
  });
});
