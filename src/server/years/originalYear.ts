import { CONFIRMED_YEAR_MAX, CONFIRMED_YEAR_MIN } from '../../shared/years';
import { artistMatches, normalizeTitle } from '../text/normalize';
import type { MbRecording } from './musicBrainz';

const MIN_SCORE = 90;

/**
 * The earliest year of the recordings that match the title and the artist. Ignores a year that the host may not save.
 * Undefined: no match.
 */
export const findOriginalYear = (
  song: { title: string; artist: string },
  recordings: readonly MbRecording[],
): number | undefined => {
  const years = recordings
    .filter(
      ({ title, artist, score }) =>
        score >= MIN_SCORE &&
        normalizeTitle(title) === normalizeTitle(song.title) &&
        artistMatches(artist, song.artist),
    )
    .flatMap(({ year }) => year ?? [])
    .filter((year) => year >= CONFIRMED_YEAR_MIN && year <= CONFIRMED_YEAR_MAX);

  return years.length ? Math.min(...years) : undefined;
};
