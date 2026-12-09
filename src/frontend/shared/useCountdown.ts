import { useEffect, useState } from 'react';

import type { StealWindow } from '../../shared/game';

/** How often the countdown redraws. */
const TICK_MS = 100;

/**
 * Milliseconds left in a steal window. The server sends the time left when it made the view; this counts down from
 * the moment the view arrived on this screen's own clock, so a wrong clock on the TV or the phone does not matter.
 * It holds still while the window is frozen (the game is paused).
 * @param steal - The window of the latest view, or null.
 * @returns the ms left (0 without a window).
 */
export const useCountdown = (steal: StealWindow | null): number => {
  const [left, setLeft] = useState(steal?.remainingMs ?? 0);
  useEffect(() => {
    setLeft(steal?.remainingMs ?? 0);
    if (!steal || steal.frozen) return undefined;
    const arrived = performance.now();
    const timer = setInterval(() => setLeft(Math.max(0, steal.remainingMs - (performance.now() - arrived))), TICK_MS);
    return () => clearInterval(timer);
  }, [steal]);
  return left;
};

/**
 * Whole seconds to show for a time left: 10 s down to 1 while the window runs, never 0 before it ends.
 * @param ms - Time left.
 */
export const secondsLeft = (ms: number): number => Math.ceil(ms / 1000);
