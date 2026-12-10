/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import type { PublicPlayer, RevealView } from '../../../shared/game';
import { REVEAL_SHOW_MS } from '../../shared/reveal';
import { RevealAnimation } from './RevealAnimation';

const reveal: RevealView = {
  turnId: 't1',
  card: { title: 'Song', artist: 'Band', year: 1990 },
  cover: null,
  outcome: 'right',
  answer: null,
  steals: [],
  stolenBy: null,
};
const player: PublicPlayer = {
  id: 'p1',
  name: 'Ola',
  color: '#fff',
  avatar: 'kasia',
  phone: true,
  tokens: 2,
  timeline: [],
  stats: { steals: 0, right: 0 },
};

describe('RevealAnimation', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  it('closes itself after the show time, although the host re-renders it with a new callback', () => {
    jest.useFakeTimers();
    const onDone = jest.fn();
    const root = createRoot(document.createElement('div'));
    // A new `onDone` on every render, like the host screen does every 100 ms
    const show = () => (
      <RevealAnimation
        kind="hit"
        reveal={reveal}
        active={player}
        thief={undefined}
        gapText=""
        onDone={() => onDone()}
      />
    );
    act(() => root.render(show()));
    const step = REVEAL_SHOW_MS.hit / 4;
    for (let i = 0; i < 3; i++) {
      act(() => jest.advanceTimersByTime(step));
      act(() => root.render(show()));
    }
    expect(onDone).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(step));
    expect(onDone).toHaveBeenCalledTimes(1);
    act(() => root.unmount());
    jest.useRealTimers();
  });
});
