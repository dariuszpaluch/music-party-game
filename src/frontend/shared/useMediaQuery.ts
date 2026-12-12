import { useSyncExternalStore } from 'react';

/**
 * Follows a CSS media query, for a size that CSS cannot change (a component that takes its size as a number).
 * @param query - The media query, e.g. `(max-height: 900px)`.
 * @returns whether it matches now. A browser without `matchMedia` (a test) counts as no match.
 */
export const useMediaQuery = (query: string): boolean =>
  useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== 'function') return () => undefined;
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
    () => false,
  );
