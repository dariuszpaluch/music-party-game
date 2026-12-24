import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const MOVE_MS = 350;

const placesIn = (box: HTMLElement): Map<string, DOMRect> =>
  new Map(
    [...box.querySelectorAll<HTMLElement>('[data-flip]')].map((el) => [
      el.dataset.flip ?? '',
      el.getBoundingClientRect(),
    ]),
  );

const cancelMoves = (box: HTMLElement): void =>
  box.querySelectorAll('[data-flip]').forEach((el) => el.getAnimations().forEach((a) => a.cancel()));

const isMoving = (box: HTMLElement): boolean =>
  [...box.querySelectorAll('[data-flip]')].some((el) => el.getAnimations().length > 0);

/** An element with the same `data-flip` key in a new place counts as the same one, even when React made it anew. */
export const useFlip = (box: RefObject<HTMLElement | null>): void => {
  const places = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    if (!box.current) {
      return;
    }

    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    cancelMoves(box.current);
    const next = placesIn(box.current);
    box.current.querySelectorAll<HTMLElement>('[data-flip]').forEach((element) => {
      const rect = next.get(element.dataset.flip ?? '');
      const old = places.current.get(element.dataset.flip ?? '');

      if (reduced || !old || !rect) {
        return;
      }

      const dx = old.left - rect.left;
      const dy = old.top - rect.top;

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

    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', savePlaces, { capture: true });
    };
  }, [box]);
};
