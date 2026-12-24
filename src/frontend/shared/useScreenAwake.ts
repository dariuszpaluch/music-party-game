import { useEffect } from 'react';

const letScreenSleep = (): void => undefined;

const keepScreenOn = (): (() => void) => {
  const request = navigator.wakeLock.request('screen').catch(() => undefined);

  return () => void request.then((lock) => lock?.release());
};

/**
 * Keeps the screen of the device on while `isAwake` and the page is in view. The browser drops its lock when the page
 * is hidden, so the hook asks again when the page comes back. Without the Screen Wake Lock API (an `http` address, an
 * old browser), or when the browser refuses, the screen sleeps as usual.
 */
export const useScreenAwake = (isAwake: boolean): void => {
  useEffect(() => {
    if (!isAwake || !('wakeLock' in navigator)) {
      return undefined;
    }

    let release = letScreenSleep;

    const followPage = (): void => {
      release();
      release = document.visibilityState === 'visible' ? keepScreenOn() : letScreenSleep;
    };

    followPage();
    document.addEventListener('visibilitychange', followPage);

    return () => {
      document.removeEventListener('visibilitychange', followPage);
      release();
    };
  }, [isAwake]);
};
