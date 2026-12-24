/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { RevealView, TvPlayer } from '../../../../shared/game';
import { mount } from '../../../testing/mount';
import {
  makeReveal,
  makeRevealedTurn,
  makeTable,
  makeTimeline,
  makeTvPlayer,
  makeUnansweredReveal,
} from '../../../testing/viewFixtures';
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
  turn: makeRevealedTurn({ playerId: 'p1', position: 0, reveal: RIGHT }),
});

describe('RevealMain', () => {
  const show = (active: TvPlayer, reveal: RevealView = RIGHT, hostTrade = jest.fn()): HTMLElement =>
    mount(
      <RevealMain
        active={active}
        players={[active, thief]}
        table={table}
        nextId="p2"
        result={makeRevealedTurn({ position: 0, reveal })}
        spotifyId={null}
        onJudge={() => undefined}
        isJudging={false}
        rowActions={(player) =>
          rowActionsOf(player, { sending: false, actions: { hostClaimSteal: jest.fn(), hostTrade } })
        }
      />,
    ).container;

  it.each<{ name: string; reveal: RevealView }>([
    { name: 'right', reveal: RIGHT },
    { name: 'wrong', reveal: { ...RIGHT, outcome: 'wrong' } },
    {
      name: 'stolen',
      reveal: { ...RIGHT, outcome: 'wrong', stolenBy: 'p2', steals: [{ playerId: 'p2', position: 1 }] },
    },
    { name: 'time over', reveal: makeUnansweredReveal({ card: RIGHT.card }) },
    {
      name: 'an open Verdict',
      reveal: { ...RIGHT, answer: { title: '', artist: '', mode: 'voice', verdict: 'pending', tokenGranted: false } },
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
