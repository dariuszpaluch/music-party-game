import { useSyncExternalStore } from 'react';

const subscribe = (onChange: () => void): (() => void) => {
  const viewport = window.visualViewport;
  viewport?.addEventListener('resize', onChange);
  viewport?.addEventListener('scroll', onChange);

  return () => {
    viewport?.removeEventListener('resize', onChange);
    viewport?.removeEventListener('scroll', onChange);
  };
};

const heightWithoutPinchZoom = ({ height, scale }: VisualViewport): number => height * scale;

const readHeight = (): number => {
  const viewport = window.visualViewport;

  return Math.round(viewport ? heightWithoutPinchZoom(viewport) : window.innerHeight);
};

const readCoveredBottom = (): number =>
  Math.max(0, window.innerHeight - readHeight() - Math.round(window.visualViewport?.offsetTop ?? 0));

/**
 * The part of the page that an open keyboard leaves in view, in px.
 * Android Chrome makes the page lower (`interactive-widget` in `index.ejs`), so `coveredBottom` stays 0.
 * iOS Safari keeps the height of the page and covers its bottom: `coveredBottom` is the height of that part.
 */
export const useVisibleArea = (): { height: number; coveredBottom: number } => ({
  height: useSyncExternalStore(subscribe, readHeight),
  coveredBottom: useSyncExternalStore(subscribe, readCoveredBottom),
});
