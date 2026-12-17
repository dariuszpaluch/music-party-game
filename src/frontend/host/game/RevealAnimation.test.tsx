/**
 * @jest-environment jsdom
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';

import type { PublicPlayer, RevealView } from '../../../shared/game';
import type { RevealKind } from '../../shared/reveal';
import { RevealAnimation } from './RevealAnimation';
import { REVEAL_SHOW_MS, REVEAL_STILL_MS } from './revealTiming';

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
  avatar: 'avatar-1',
  phone: true,
  tokens: 2,
  timeline: [],
  stats: { steals: 0, right: 0 },
};

const thief: PublicPlayer = { ...player, id: 'p2', name: 'Tomek' };

const signsOf = (kind: RevealKind): string[] => {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() =>
    root.render(
      <RevealAnimation
        kind={kind}
        reveal={reveal}
        trackId={null}
        active={player}
        thief={kind === 'stolen' ? thief : undefined}
        gapText=""
        onDone={() => undefined}
      />,
    ),
  );
  const names = [...host.querySelectorAll('[role="img"]')].map((sign) => sign.getAttribute('aria-label') ?? '');
  act(() => root.unmount());

  return names;
};

describe('RevealAnimation', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });

  it('shows TRAFIONE! for a hit', () => {
    expect(signsOf('hit')).toEqual(['TRAFIONE!']);
  });

  it('shows PUDŁO for a miss, without the old stamp', () => {
    expect(signsOf('miss')).toEqual(['PUDŁO']);
  });

  it('shows PUDŁO, KRADZIEŻ! and the KRADNIE! tube for a steal', () => {
    expect(signsOf('stolen')).toEqual(['PUDŁO', 'KRADZIEŻ!', 'KRADNIE!']);
  });

  it('links the cover credit to the song on Spotify, and only when there is one', () => {
    const render = (cover: string | null) => {
      const host = document.createElement('div');
      const root = createRoot(host);
      act(() =>
        root.render(
          <RevealAnimation
            kind="hit"
            reveal={{ ...reveal, cover }}
            trackId="TRACK"
            active={player}
            thief={undefined}
            gapText=""
            onDone={() => undefined}
          />,
        ),
      );
      const credit = host.querySelector('a[data-testid="cover-credit"]');
      const found = credit && {
        text: credit.textContent,
        href: credit.getAttribute('href'),
        target: credit.getAttribute('target'),
        rel: credit.getAttribute('rel'),
      };
      act(() => root.unmount());

      return found;
    };

    expect(render('https://i.scdn.co/image/x')).toEqual({
      text: 'Okładka: Spotify',
      href: 'https://open.spotify.com/track/TRACK',
      target: '_blank',
      rel: 'noopener noreferrer',
    });
    expect(render(null)).toBeNull();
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
        trackId={null}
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

  describe('with reduced motion', () => {
    const renderStill = (kind: RevealKind, onDone: () => void = () => undefined) => {
      window.matchMedia = ((query: string) => ({
        matches: true,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })) as unknown as typeof window.matchMedia;
      const host = document.createElement('div');
      const root = createRoot(host);
      act(() =>
        root.render(
          <RevealAnimation
            kind={kind}
            reveal={reveal}
            trackId={null}
            active={player}
            thief={kind === 'stolen' ? thief : undefined}
            gapText=""
            onDone={onDone}
          />,
        ),
      );

      return { host, unmount: () => act(() => root.unmount()) };
    };

    afterEach(() => {
      // @ts-expect-error jsdom has no matchMedia: put it back as it was
      delete window.matchMedia;
    });

    it('still shows the sign of a hit, with no rays', () => {
      const { host, unmount } = renderStill('hit');
      expect(host.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('TRAFIONE!');
      expect(host.querySelector('[data-testid="reveal-animation"]')?.className).toContain('still');
      expect(host.querySelector('.ray')).toBeNull();
      unmount();
    });

    it('shows PUDŁO and KRADZIEŻ! of a steal without the flying card scene', () => {
      const { host, unmount } = renderStill('stolen');
      const names = [...host.querySelectorAll('[role="img"]')].map((sign) => sign.getAttribute('aria-label'));
      expect(names).toEqual(['PUDŁO', 'KRADZIEŻ!']);
      expect(host.querySelector('[data-testid="reveal-animation-steal"]')).toBeNull();
      unmount();
    });

    it('closes itself after the short still time', () => {
      jest.useFakeTimers();
      const onDone = jest.fn();
      const { unmount } = renderStill('stolen', onDone);
      act(() => jest.advanceTimersByTime(REVEAL_STILL_MS - 1));
      expect(onDone).not.toHaveBeenCalled();
      act(() => jest.advanceTimersByTime(1));
      expect(onDone).toHaveBeenCalledTimes(1);
      unmount();
      jest.useRealTimers();
    });
  });
});
