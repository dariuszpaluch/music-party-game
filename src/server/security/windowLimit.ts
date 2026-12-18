export type WindowLimit = {
  /** False when the cap of the window is used up: the event is not counted. */
  take: () => boolean;
};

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
