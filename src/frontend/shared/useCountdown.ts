import { useEffect, useState } from 'react';

const TICK_MS = 100;

export type Running = { remainingMs: number; frozen: boolean };

/** Counts down on this screen's own clock from the moment the view arrived, so a wrong clock does not matter. Holds still while the clock is frozen. */
export const useCountdown = (steal: Running | null): number => {
  const [left, setLeft] = useState(steal?.remainingMs ?? 0);
  useEffect(() => {
    setLeft(steal?.remainingMs ?? 0);

    if (!steal || steal.frozen) {
      return undefined;
    }

    const arrived = performance.now();
    const timer = setInterval(() => setLeft(Math.max(0, steal.remainingMs - (performance.now() - arrived))), TICK_MS);

    return () => clearInterval(timer);
  }, [steal]);

  return left;
};

/** Rounds up: never 0 before the clock ends. */
export const secondsLeft = (ms: number): number => Math.ceil(ms / 1000);
