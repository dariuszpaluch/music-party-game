import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Reads the query now. A browser without `matchMedia` (a test) counts as motion allowed.
 * @returns true when the person asked for less motion.
 */
const getSnapshot = (): boolean => typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;

/**
 * Calls back when the setting changes.
 * @param onChange - React's change callback.
 * @returns the unsubscribe function.
 */
const subscribe = (onChange: () => void): (() => void) => {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const query = window.matchMedia(QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/**
 * Follows `prefers-reduced-motion` (shared by the UI components that animate).
 * @returns true when the person asked for less motion.
 */
export const useReducedMotion = (): boolean => useSyncExternalStore(subscribe, getSnapshot, () => false);
