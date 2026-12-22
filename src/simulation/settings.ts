export const DEFAULT_SEED = 540;
export const DEFAULT_RUNS = 36;

const wholeNumber = (text: string): number | null =>
  text.trim() !== '' && Number.isSafeInteger(Number(text)) ? Number(text) : null;

/** Throws on a variable that is set but not a whole number (SIM_RUNS: 1 or more), so no run passes with no games. */
export const simSettings = ({ SIM_SEED, SIM_RUNS }: NodeJS.ProcessEnv): { seed: number; runs: number } => {
  const seed = SIM_SEED === undefined ? DEFAULT_SEED : wholeNumber(SIM_SEED);
  const runs = SIM_RUNS === undefined ? DEFAULT_RUNS : wholeNumber(SIM_RUNS);

  if (seed === null) {
    throw new Error(`SIM_SEED must be a whole number, got "${SIM_SEED}"`);
  }

  if (runs === null || runs < 1) {
    throw new Error(`SIM_RUNS must be a whole number of 1 or more, got "${SIM_RUNS}"`);
  }

  return { seed, runs };
};
