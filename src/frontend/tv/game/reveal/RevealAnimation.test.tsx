/**
 * @jest-environment jsdom
 */
import { act } from 'react';

import type { RevealKind } from '../../../shared/reveal';
import { mount, type Mounted } from '../../../testing/mount';
import { makePlayer, makeReveal } from '../../../testing/viewFixtures';
import { RevealAnimation } from './RevealAnimation';
import { REVEAL_SHOW_MS, REVEAL_STILL_MS } from './revealTiming';

const reveal = makeReveal({ outcome: 'right' });
const player = makePlayer({ id: 'p1', name: 'Ola' });
const thief = makePlayer({ id: 'p2', name: 'Tomek' });

const show = (kind: RevealKind, onDone: () => void = () => undefined): Mounted =>
  mount(
    <RevealAnimation
      kind={kind}
      reveal={reveal}
      spotifyId={null}
      active={player}
      thief={kind === 'stolen' ? thief : undefined}
      positionText=""
      onDone={onDone}
    />,
  );

const signsOf = ({ container }: Mounted): (string | null)[] =>
  [...container.querySelectorAll('[role="img"]')].map((sign) => sign.getAttribute('aria-label'));

describe('RevealAnimation', () => {
  it('shows TRAFIONE! for a hit', () => {
    expect(signsOf(show('hit'))).toEqual(['TRAFIONE!']);
  });

  it('shows PUDŁO for a miss, without the old stamp', () => {
    expect(signsOf(show('miss'))).toEqual(['PUDŁO']);
  });

  it('shows PUDŁO, KRADZIEŻ! and the KRADNIE! tube for a steal', () => {
    expect(signsOf(show('stolen'))).toEqual(['PUDŁO', 'KRADZIEŻ!', 'KRADNIE!']);
  });

  it('links the cover credit to the song on Spotify, and only when there is one', () => {
    const render = (cover: string | null) => {
      const { container } = mount(
        <RevealAnimation
          kind="hit"
          reveal={{ ...reveal, cover }}
          spotifyId="S1"
          active={player}
          thief={undefined}
          positionText=""
          onDone={() => undefined}
        />,
      );
      const credit = container.querySelector('a[data-testid="cover-credit"]');

      return (
        credit && {
          text: credit.textContent,
          href: credit.getAttribute('href'),
          target: credit.getAttribute('target'),
          rel: credit.getAttribute('rel'),
        }
      );
    };

    expect(render('https://i.scdn.co/image/x')).toEqual({
      text: 'Okładka: Spotify',
      href: 'https://open.spotify.com/track/S1',
      target: '_blank',
      rel: 'noopener noreferrer',
    });
    expect(render(null)).toBeNull();
  });

  it('gives no credit to Spotify for the cover of a Song file, also when the Song has a link', () => {
    const { container } = mount(
      <RevealAnimation
        kind="hit"
        reveal={{ ...reveal, cover: '/api/covers/made-up-id' }}
        spotifyId="S1"
        active={player}
        thief={undefined}
        positionText=""
        onDone={() => undefined}
      />,
    );

    expect(container.querySelector('img')?.getAttribute('src')).toBe('/api/covers/made-up-id');
    expect(container.querySelector('[data-testid="cover-credit"]')).toBeNull();
  });

  it('closes itself after the show time, although the parent re-renders it with a new callback', () => {
    jest.useFakeTimers();
    const onDone = jest.fn();
    const animation = () => (
      <RevealAnimation
        kind="hit"
        reveal={reveal}
        spotifyId={null}
        active={player}
        thief={undefined}
        positionText=""
        onDone={() => onDone()}
      />
    );
    const { rerender } = mount(animation());
    const step = REVEAL_SHOW_MS.hit / 4;

    for (let i = 0; i < 3; i++) {
      act(() => jest.advanceTimersByTime(step));
      rerender(animation());
    }

    expect(onDone).not.toHaveBeenCalled();
    act(() => jest.advanceTimersByTime(step));
    expect(onDone).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  describe('with reduced motion', () => {
    beforeEach(() => {
      window.matchMedia = ((query: string) => ({
        matches: true,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })) as unknown as typeof window.matchMedia;
    });

    afterEach(() => {
      // @ts-expect-error jsdom has no matchMedia: put it back as it was
      delete window.matchMedia;
    });

    it('still shows the sign of a hit, with no rays', () => {
      const { container, byTestId } = show('hit');
      expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('TRAFIONE!');
      expect(byTestId('reveal-animation')?.className).toContain('still');
      expect(container.querySelector('.ray')).toBeNull();
    });

    it('shows PUDŁO and KRADZIEŻ! of a steal without the flying card scene', () => {
      const screen = show('stolen');
      expect(signsOf(screen)).toEqual(['PUDŁO', 'KRADZIEŻ!']);
      expect(screen.byTestId('reveal-animation-steal')).toBeNull();
    });

    it('closes itself after the short still time', () => {
      jest.useFakeTimers();
      const onDone = jest.fn();
      show('stolen', onDone);
      act(() => jest.advanceTimersByTime(REVEAL_STILL_MS - 1));
      expect(onDone).not.toHaveBeenCalled();
      act(() => jest.advanceTimersByTime(1));
      expect(onDone).toHaveBeenCalledTimes(1);
      jest.useRealTimers();
    });
  });
});
