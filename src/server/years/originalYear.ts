import { artistMatches, normalizeTitle } from '../text/normalize';
import type { MbRecording } from './musicBrainz';

const MIN_SCORE = 90;

/** The earliest year of the recordings that match the title and the artist. Undefined: no match. */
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
    .flatMap(({ year }) => year ?? []);

  return years.length ? Math.min(...years) : undefined;
};
