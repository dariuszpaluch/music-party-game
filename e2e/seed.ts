/**
 * A small seeded random function (mulberry32), so a test can fix the deck order and the turn order of its game.
 * @param seed - Any integer.
 * @returns a function that returns numbers in [0, 1), the same list for the same seed.
 */
export const seededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
