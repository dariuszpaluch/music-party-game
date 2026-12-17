import { useEffect, useState } from 'react';

const TICK_MS = 100;

export type Running = { remainingMs: number; frozen: boolean };

/** The server sends the time left when it made the view; this counts down from the moment the view arrived on this screen's own clock, so a wrong clock on the TV or the phone does not matter. It holds still while the clock is frozen (the game is paused). */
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

/** 10 s down to 1 while the window runs, never 0 before it ends. */
export const secondsLeft = (ms: number): number => Math.ceil(ms / 1000);
