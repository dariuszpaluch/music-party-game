import { formatSongTime } from './songTime';

describe('formatSongTime', () => {
  it.each([
    [0, '0:00'],
    [999, '0:00'],
    [42_000, '0:42'],
    [65_500, '1:05'],
    [600_000, '10:00'],
    [-5_000, '0:00'],
  ])('writes %i ms as %s', (ms, text) => {
    expect(formatSongTime(ms)).toBe(text);
  });
});
