import { useCallback, useSyncExternalStore } from 'react';

/**
 * Follows a CSS media query, for a size that CSS cannot change (a component that takes its size as a number).
 * @param query - The media query, e.g. `(max-height: 900px)`.
 * @returns whether it matches now. A browser without `matchMedia` (a test) counts as no match.
 */
export const useMediaQuery = (query: string): boolean => {
  // A stable function per query: React subscribes again when it changes
  const subscribe = useCallback(
    (onChange: () => void): (() => void) => {
      if (typeof window.matchMedia !== 'function') return () => undefined;
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
    () => false,
  );
};
