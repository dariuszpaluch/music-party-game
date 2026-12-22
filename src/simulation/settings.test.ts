import { DEFAULT_RUNS, DEFAULT_SEED, simSettings } from './settings';

describe('simulator settings', () => {
  it('takes the defaults without the variables', () => {
    expect(simSettings({})).toEqual({ seed: DEFAULT_SEED, runs: DEFAULT_RUNS });
  });

  it('takes the numbers of the variables', () => {
    expect(simSettings({ SIM_SEED: '-7', SIM_RUNS: '500' })).toEqual({ seed: -7, runs: 500 });
    expect(simSettings({ SIM_SEED: '0' })).toEqual({ seed: 0, runs: DEFAULT_RUNS });
  });

  it.each(['', ' ', 'abc', '1.5', 'Infinity'])('refuses SIM_SEED="%s"', (text) => {
    expect(() => simSettings({ SIM_SEED: text })).toThrow(`SIM_SEED must be a whole number, got "${text}"`);
  });

  it.each(['', 'abc', '0', '-1', '2.5'])('refuses SIM_RUNS="%s"', (text) => {
    expect(() => simSettings({ SIM_RUNS: text })).toThrow(
      `SIM_RUNS must be a whole number of 1 or more, got "${text}"`,
    );
  });
});
