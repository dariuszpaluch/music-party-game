import type { MbRecording } from './musicBrainz';
import { findOriginalYear } from './originalYear';

const rec = (title: string, artist: string, year: number | undefined, score = 100): MbRecording => ({
  title,
  artist,
  year,
  score,
});
const song = { title: 'The Whole of the Moon - 2004 Remaster', artist: 'The Waterboys' };

describe('findOriginalYear', () => {
  it('gives the earliest year of the matches: it wins over the remaster year', () => {
    expect(
      findOriginalYear(song, [
        rec('The Whole of the Moon', 'The Waterboys', 2004),
        rec('The Whole of the Moon (2004 remaster)', 'The Waterboys', 1985, 98),
      ]),
    ).toBe(1985);
  });

  it('gives the earliest year also when the best match is a later one', () => {
    expect(
      findOriginalYear({ title: 'Highway to Hell', artist: 'AC/DC' }, [
        rec('Highway to Hell', 'AC/DC', 2003, 100),
        rec('Highway to Hell', 'AC/DC', 1979, 90),
      ]),
    ).toBe(1979);
  });

  it('gives no year without a match: other title, other artist, low score or no date', () => {
    expect(
      findOriginalYear(song, [
        rec('Other Song', 'The Waterboys', 1985),
        rec('The Whole of the Moon', 'Someone Else', 1985),
        rec('The Whole of the Moon', 'The Waterboys', 1985, 89),
        rec('The Whole of the Moon', 'The Waterboys', undefined),
      ]),
    ).toBeUndefined();
  });

  it('ignores a year that the host may not save (1900 to 2100)', () => {
    const inYears = (...years: number[]) =>
      findOriginalYear(
        song,
        years.map((year) => rec('The Whole of the Moon', 'The Waterboys', year)),
      );
    expect(inYears(1899, 1985)).toBe(1985);
    expect(inYears(1900, 1985)).toBe(1900);
    expect(inYears(2100)).toBe(2100);
    expect(inYears(2101)).toBeUndefined();
  });

  it('matches a title with a version in brackets', () => {
    expect(
      findOriginalYear({ title: 'Bawmy Się ( Radio Edit)', artist: 'Mega Dance' }, [
        rec('Bawmy się', 'Mega Dance', 2015),
      ]),
    ).toBe(2015);
  });
});
