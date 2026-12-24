import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const MOVE_MS = 350;

type Point = { left: number; top: number };
type Place = { onScreen: Point; frame: Element | null; inFrame: Point };

const placeOf = (element: HTMLElement): Place => {
  const { left, top } = element.getBoundingClientRect();
  const frame = element.closest('[data-flip-frame]');
  const start = frame?.getBoundingClientRect() ?? { left: 0, top: 0 };

  return { onScreen: { left, top }, frame, inFrame: { left: left - start.left, top: top - start.top } };
};

const placesIn = (box: HTMLElement): Map<string, Place> =>
  new Map([...box.querySelectorAll<HTMLElement>('[data-flip]')].map((el) => [el.dataset.flip ?? '', placeOf(el)]));

const cancelMoves = (box: HTMLElement): void =>
  box.querySelectorAll('[data-flip]').forEach((el) => el.getAnimations().forEach((a) => a.cancel()));

const isMoving = (box: HTMLElement): boolean =>
  [...box.querySelectorAll('[data-flip]')].some((el) => el.getAnimations().length > 0);

/**
 * An element with the same `data-flip` key in a new place counts as the same one, even when React made it anew. Inside
 * a `data-flip-frame` only a move in the frame counts, so a frame that scrolls with a transform slides nothing.
 */
export const useFlip = (box: RefObject<HTMLElement | null>): void => {
  const places = useRef(new Map<string, Place>());
  useLayoutEffect(() => {
    if (!box.current) {
      return;
    }

    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    cancelMoves(box.current);
    const next = placesIn(box.current);
    box.current.querySelectorAll<HTMLElement>('[data-flip]').forEach((element) => {
      const place = next.get(element.dataset.flip ?? '');
      const old = places.current.get(element.dataset.flip ?? '');

      if (reduced || !old || !place) {
        return;
      }

      const from = old.frame === place.frame ? 'inFrame' : 'onScreen';
      const dx = Math.round(old[from].left - place[from].left);
      const dy = Math.round(old[from].top - place[from].top);

      if (!dx && !dy) {
        return;
      }

      element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
        duration: MOVE_MS,
        easing: 'ease-out',
      });
    });
    places.current = next;
  });

  useEffect(() => {
    const element = box.current;

    if (!element) {
      return;
    }

    const savePlaces = (): void => {
      if (isMoving(element)) {
        return;
      }

      places.current = placesIn(element);
    };

    const observer = new ResizeObserver(savePlaces);
    observer.observe(element);
    // A scroll event does not bubble. Without it, the next render would animate the way the host scrolled
    element.addEventListener('scroll', savePlaces, { capture: true, passive: true });
    // After the scroll of a frame, for a render that puts its elements in another frame
    element.addEventListener('transitionend', savePlaces);

    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', savePlaces, { capture: true });
      element.removeEventListener('transitionend', savePlaces);
    };
  }, [box]);
};
