import { useLayoutEffect, useRef, type RefObject } from 'react';

const MOVE_MS = 350;

/**
 * Slides the marked elements of a box from their old place to the new one after each render, instead of letting them
 * jump (the FLIP technique: measure, then animate the difference back to zero). Mark an element with
 * `data-flip="<key>"`; an element with the same key in a new place counts as the same one, even when React made it anew.
 * @param box - The element that holds the marked elements.
 */
export const useFlip = (box: RefObject<HTMLElement | null>): void => {
  const places = useRef(new Map<string, DOMRect>());
  useLayoutEffect(() => {
    if (!box.current) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const next = new Map<string, DOMRect>();
    box.current.querySelectorAll<HTMLElement>('[data-flip]').forEach((element) => {
      // A move still running would shift the measured place
      element.getAnimations().forEach((animation) => animation.cancel());
      const rect = element.getBoundingClientRect();
      const key = element.dataset.flip ?? '';
      next.set(key, rect);
      const old = places.current.get(key);
      if (reduced || !old) return;
      const dx = old.left - rect.left;
      const dy = old.top - rect.top;
      if (!dx && !dy) return;
      element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
        duration: MOVE_MS,
        easing: 'ease-out',
      });
    });
    places.current = next;
  });
};
