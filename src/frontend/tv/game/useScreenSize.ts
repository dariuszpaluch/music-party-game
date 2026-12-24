import { useSyncExternalStore } from 'react';

import type { ScreenSize } from './timelineRows';

const subscribeToResize = (onChange: () => void): (() => void) => {
  window.addEventListener('resize', onChange);

  return () => window.removeEventListener('resize', onChange);
};

export const useScreenSize = (): ScreenSize => ({
  width: useSyncExternalStore(
    subscribeToResize,
    () => innerWidth,
    () => 0,
  ),
  height: useSyncExternalStore(
    subscribeToResize,
    () => innerHeight,
    () => 0,
  ),
});
