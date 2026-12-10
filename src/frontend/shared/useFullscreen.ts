import { useCallback, useEffect, useState } from 'react';

/**
 * Full screen of the page. `supported` is false where the browser has no Fullscreen API (iPhone Safari): then the
 * screens show no button at all.
 * @returns whether it is supported, whether the page is full screen now, and the toggle.
 */
export const useFullscreen = () => {
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled === true;
  const [active, setActive] = useState(() => supported && document.fullscreenElement !== null);

  useEffect(() => {
    if (!supported) return undefined;
    const sync = (): void => setActive(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, [supported]);

  /** A refused request (no user gesture, blocked by the browser) changes nothing: the state follows the event. */
  const toggle = useCallback((): void => {
    const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    done.catch(() => undefined);
  }, []);

  return { supported, active, toggle };
};
