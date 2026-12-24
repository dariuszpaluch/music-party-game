import { useCallback, useMemo, useSyncExternalStore, type CSSProperties } from 'react';

const SECOND_MS = 1_000;

export type Running = { remainingMs: number; frozen: boolean };

export type TimedClock = Running & { durationMs: number };

const arrivals = new WeakMap<Running, number>();

const arrivalOf = (clock: Running): number => {
  const arrival = arrivals.get(clock) ?? performance.now();
  arrivals.set(clock, arrival);

  return arrival;
};

const leftOf = (clock: Running): number => {
  const arrival = arrivalOf(clock);

  return Math.max(0, clock.frozen ? clock.remainingMs : clock.remainingMs - (performance.now() - arrival));
};

const isClock = (value: unknown): value is Running =>
  typeof value === 'object' && value !== null && 'remainingMs' in value;

/** Parses a view of the server and notes when its clocks came, so a screen that opens later counts from that moment. */
export const parseView = <T>(json: string): T =>
  JSON.parse(json, (_key, value: unknown) => {
    if (isClock(value)) {
      arrivalOf(value);
    }

    return value;
  }) as T;

/** Rounds up: never 0 before the clock ends. */
export const secondsLeft = (ms: number): number => Math.ceil(ms / SECOND_MS);

/**
 * The whole seconds left, 0 without a clock. It renders the component only when the second changes. It counts on this
 * screen's own clock from the moment the view arrived, so a wrong clock does not matter.
 */
export const useCountdown = (clock: Running | null): number => {
  const subscribe = useCallback(
    (onSecond: () => void): (() => void) => {
      let wakeUp: ReturnType<typeof setTimeout> | undefined;

      const waitForNextSecond = (): void => {
        const left = clock && !clock.frozen ? leftOf(clock) : 0;

        if (left === 0) {
          return;
        }

        wakeUp = setTimeout(
          () => {
            onSecond();
            waitForNextSecond();
          },
          left - (secondsLeft(left) - 1) * SECOND_MS,
        );
      };

      waitForNextSecond();

      return () => clearTimeout(wakeUp);
    },
    [clock],
  );

  return useSyncExternalStore(subscribe, () => (clock ? secondsLeft(leftOf(clock)) : 0));
};

/** The part of the full time that the shown seconds are, 0 to 1. */
export const shareOf = (seconds: number, { durationMs }: TimedClock): number =>
  durationMs > 0 ? Math.min(1, (seconds * SECOND_MS) / durationMs) : 0;

/**
 * For a CSS animation that runs as long as the clock: `--window` is the full time, `--spent` the time that is gone,
 * `--play` the play state. Put `key` on the animated element: a new clock then starts the animation again, because a
 * running one does not follow a new `--spent`.
 */
export const useClockMotion = (clock: TimedClock): { key: string; style: CSSProperties } =>
  useMemo(() => {
    const spent = Math.round(clock.durationMs - leftOf(clock));

    return {
      key: `${arrivalOf(clock)}-${clock.remainingMs}`,
      style: {
        '--window': `${clock.durationMs}ms`,
        '--spent': `${Math.min(clock.durationMs, Math.max(0, spent))}ms`,
        '--play': clock.frozen ? 'paused' : 'running',
      } as CSSProperties,
    };
  }, [clock]);
