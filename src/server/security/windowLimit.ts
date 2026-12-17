export type WindowLimit = {
  /** Counts one event. False when the cap of the window is already used (the event is not counted). */
  take: () => boolean;
};

/** At most `max` events in any `windowMs`, counted from the clock `now` (ms). */
export const createWindowLimit = (max: number, windowMs: number, now: () => number = Date.now): WindowLimit => {
  let times: number[] = [];

  return {
    take: () => {
      const current = now();
      times = times.filter((time) => time > current - windowMs);

      if (times.length >= max) {
        return false;
      }

      times.push(current);

      return true;
    },
  };
};
