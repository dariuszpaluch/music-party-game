import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const MOVE_MS = 350;

const placesIn = (box: HTMLElement): Map<string, DOMRect> =>
  new Map(
    [...box.querySelectorAll<HTMLElement>('[data-flip]')].map((el) => [
      el.dataset.flip ?? '',
      el.getBoundingClientRect(),
    ]),
  );

/** FLIP: measure, then animate the difference back to zero. An element with the same `data-flip` key in a new place counts as the same one, even when React made it anew. */
export const useFlip = (box: RefObject<HTMLElement | null>): void => {
  const places = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    if (!box.current) {
      return;
    }

    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // A move still running would shift the measured place
    box.current.querySelectorAll('[data-flip]').forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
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

  // The layout can change without a render (the page loads fonts, a scrollbar comes, the window resizes). Remember
  // the new places then, or the next render slides the elements in from where they stood before.
  useEffect(() => {
    const element = box.current;

    if (!element) {
      return;
    }

    const observer = new ResizeObserver(() => {
      // A running slide is mid-way; the place saved at its start is already its end
      if ([...element.querySelectorAll('[data-flip]')].some((el) => el.getAnimations().length)) {
        return;
      }

      places.current = placesIn(element);
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, [box]);
};
