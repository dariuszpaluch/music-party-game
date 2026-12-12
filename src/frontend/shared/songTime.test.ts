import { formatSongProgress, formatSongTime } from './songTime';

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

describe('formatSongProgress', () => {
  it.each([
    [12_000, 225_000, '0:12 / 3:45'],
    [12_000, null, '0:12'],
    [300_000, 225_000, '3:45 / 3:45'],
    [0, 0, '0:00 / 0:00'],
  ])('writes %i ms of %p ms as %s', (elapsedMs, durationMs, text) => {
    expect(formatSongProgress(elapsedMs, durationMs)).toBe(text);
  });
});
