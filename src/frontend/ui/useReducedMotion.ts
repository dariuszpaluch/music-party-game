import { useMediaQuery } from './useMediaQuery';

const QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Follows `prefers-reduced-motion` (shared by the UI components that animate).
 * @returns true when the person asked for less motion.
 */
export const useReducedMotion = (): boolean => useMediaQuery(QUERY);
