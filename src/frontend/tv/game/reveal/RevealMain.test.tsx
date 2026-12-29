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
  const show = (
    active: TvPlayer,
    reveal: RevealView = RIGHT,
    hostTrade = jest.fn(),
    onJudge = jest.fn(),
  ): HTMLElement =>
    mount(
      <RevealMain
        active={active}
        players={[active, thief]}
        table={table}
        nextId="p2"
        result={makeRevealedTurn({ position: 0, reveal })}
        spotifyId={null}
        onJudge={onJudge}
        isJudging={false}
        rowActions={(player) =>
          rowActionsOf(player, { sending: false, actions: { hostClaimSteal: jest.fn(), hostTrade } })
        }
      />,
    ).container;

  it.each([
    ['from Spotify', 'https://i.scdn.co/image/x', 'Okładka: Spotify'],
    ['from a Song file', '/api/covers/made-up-id', undefined],
  ])('says where a cover %s comes from only when it is Spotify', (_from, cover, credit) => {
    const container = show(guest, { ...RIGHT, cover });

    expect(container.querySelector('[data-testid="reveal-cover"]')?.getAttribute('src')).toBe(cover);
    expect(container.querySelector('[data-testid="cover-credit"]')?.textContent).toBe(credit);
  });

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

  it.each<[string, RevealView]>([
    ['landed', RIGHT],
    ['falling', { ...RIGHT, outcome: 'wrong' }],
  ])('shows the avatar and the name of the Active player on the tag of the %s card', (_role, reveal) => {
    const tag = show({ ...guest, avatar: 'avatar-2' }, reveal).querySelector<HTMLElement>('[data-testid="reveal-tag"]');

    expect(tag?.querySelector('img')?.getAttribute('src')).toBe('/public/avatars/avatar-2.svg');
    expect(tag?.textContent).toBe('Babcia');
  });

  it.each(['type', 'voice'] as const)('lets the host give the Token after a "no" (%s)', (mode) => {
    const onJudge = jest.fn();
    const answer = { title: '', artist: '', mode, verdict: 'none' as const, tokenGranted: false };
    const container = show(guest, { ...RIGHT, answer }, jest.fn(), onJudge);

    act(() => container.querySelector<HTMLElement>('[data-testid="verdict-accept"]')?.click());

    expect(onJudge.mock.calls).toEqual([[true]]);
  });

  it('has no button for the Token when the player got one or gave no Answer', () => {
    for (const reveal of [
      {
        ...RIGHT,
        answer: { title: 'a', artist: 'b', mode: 'type' as const, verdict: 'given' as const, tokenGranted: true },
      },
      makeUnansweredReveal({ card: RIGHT.card }),
    ]) {
      expect(show(guest, reveal).querySelector('[data-testid="verdict-accept"]')).toBeNull();
    }
  });

  describe('the Steal on the Timeline of the Active player', () => {
    const active = makeTvPlayer({ ...guest, timeline: makeTimeline([1970, 1980, 1990]) });
    const wrong: RevealView = { ...RIGHT, card: { ...RIGHT.card, year: 1985 }, outcome: 'wrong' };

    const placesOf = (reveal: RevealView): (string | undefined)[] => {
      const places = show(active, reveal).querySelectorAll<HTMLElement>(
        '[data-testid="tv-card"], [data-testid="mystery-card"], [data-testid="steal-position"], [data-testid^="reveal-card"]',
      );

      return [...places].map(({ dataset: { testid, state } }) => (state ? `${testid}:${state}` : testid));
    };

    it.each<{ name: string; reveal: RevealView; places: string[] }>([
      {
        name: 'a won Steal stands with the card, and the wrong Position keeps the "?" card',
        reveal: { ...wrong, stolenBy: 'p2', steals: [{ playerId: 'p2', position: 2 }] },
        places: ['mystery-card:missed', 'tv-card', 'tv-card', 'steal-position:won', 'reveal-card-flying', 'tv-card'],
      },
      {
        name: 'a Steal that failed because the Active player was right',
        reveal: { ...RIGHT, steals: [{ playerId: 'p2', position: 2 }] },
        places: ['reveal-card-landed', 'tv-card', 'tv-card', 'steal-position:missed'],
      },
      {
        name: 'a Steal that failed while the card drops',
        reveal: { ...wrong, steals: [{ playerId: 'p2', position: 1 }] },
        places: ['reveal-card-falling', 'tv-card', 'steal-position:missed', 'tv-card', 'tv-card'],
      },
      {
        name: 'a Steal of a player who left the game',
        reveal: { ...wrong, stolenBy: 'gone', steals: [{ playerId: 'gone', position: 2 }] },
        places: ['reveal-card-falling', 'tv-card', 'tv-card', 'tv-card'],
      },
    ])('$name', ({ reveal, places }) => {
      expect(placesOf(reveal)).toEqual(places);
    });

    it('puts a won Steal before the wrong Position when the thief chose an earlier one', () => {
      const container = mount(
        <RevealMain
          active={active}
          players={[active, thief]}
          table={table}
          nextId="p2"
          result={makeRevealedTurn({
            position: 3,
            reveal: { ...wrong, stolenBy: 'p2', steals: [{ playerId: 'p2', position: 2 }] },
          })}
          spotifyId={null}
          onJudge={() => undefined}
          isJudging={false}
        />,
      ).container;
      const order = [
        ...container.querySelectorAll<HTMLElement>('[data-testid="mystery-card"], [data-testid="reveal-card-flying"]'),
      ].map(({ dataset }) => dataset.testid);

      expect(order).toEqual(['reveal-card-flying', 'mystery-card']);
    });

    it('marks a thief whose time ran out in the player list only', () => {
      const container = show(active, { ...wrong, timedOutThief: 'p2' });

      expect(container.querySelector('[data-player-id="p2"] [data-testid="tv-failed-steal-tag"]')?.textContent).toBe(
        'czas minął',
      );
      expect(container.querySelector('[data-player-id="p1"] [data-testid="tv-failed-steal-tag"]')).toBeNull();
      expect(container.querySelector('[data-testid="steal-position"]')).toBeNull();
    });

    it.each([
      { name: 'off screen', position: 12, tag: 'pudło' },
      { name: 'on screen', position: 7, tag: undefined },
    ])('marks a failed Steal $name in the player list: $tag', ({ position, tag }) => {
      const long = makeTvPlayer({
        ...active,
        timeline: makeTimeline(Array.from({ length: 15 }, (_, i) => 1980 + i)),
      });
      const container = show(long, { ...RIGHT, steals: [{ playerId: 'p2', position }] });

      expect(container.querySelector('[data-player-id="p2"] [data-testid="tv-failed-steal-tag"]')?.textContent).toBe(
        tag,
      );
    });
  });

  it('shows no Trade button on the row of a Phoneless player who cannot trade', () => {
    const container = show({ ...guest, canTrade: false });

    expect(container.querySelector('[data-player-id="p1"]')).not.toBeNull();
    expect(container.querySelector('[data-player-id="p1"] [data-testid="row-trade"]')).toBeNull();
  });
});
