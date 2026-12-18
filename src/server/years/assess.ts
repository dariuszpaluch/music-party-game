import type { UnsureReason, YearEntry } from '../../shared/years';
import { artistMatches, normalizeTitle } from '../text/normalize';
import type { MbRecording } from './musicBrainz';

const MIN_SCORE = 90;
const MAX_SPREAD = 2;
const MAX_PLAIN_GAP = 10;

type Match = MbRecording & { year: number };

export type Verdict = Pick<YearEntry, 'status' | 'year' | 'mbYear' | 'reason'>;

const matching = (song: { title: string; artist: string }, recordings: readonly MbRecording[]): Match[] =>
  recordings
    .filter(
      (recording): recording is Match =>
        recording.year !== undefined &&
        recording.score >= MIN_SCORE &&
        normalizeTitle(recording.title) === normalizeTitle(song.title) &&
        artistMatches(recording.artist, song.artist),
    )
    .sort((a, b) => b.score - a.score);

/** The reasons for `unsure` are in `UnsureReason`. An unsure verdict keeps the CSV year until the host fixes it. */
export const assessYear = (
  song: { title: string; artist: string },
  csvYear: number,
  recordings: readonly MbRecording[],
): Verdict => {
  const unsure = (reason: UnsureReason, mbYear?: number): Verdict => ({
    status: 'unsure',
    year: csvYear,
    reason,
    mbYear,
  });
  const hits = matching(song, recordings);

  if (hits.length === 0) {
    return unsure('no-match');
  }

  const years = hits.map(({ year }) => year);
  const mbYear = Math.min(...years);

  if (mbYear > csvYear) {
    return unsure('later-than-csv', mbYear);
  }

  const csvYearIsTheEarliestMatch = mbYear === csvYear;

  if (csvYearIsTheEarliestMatch) {
    return { status: 'ok', year: mbYear, mbYear };
  }

  const loneHitFarFromCsvYear = hits.length === 1 && csvYear - mbYear > MAX_PLAIN_GAP;

  if (loneHitFarFromCsvYear) {
    return unsure('single-hit-far', mbYear);
  }

  if (Math.max(...years) - mbYear <= MAX_SPREAD) {
    return { status: 'ok', year: mbYear, mbYear };
  }

  if (csvYear - mbYear > MAX_PLAIN_GAP && years.filter((year) => year === mbYear).length < 2) {
    return unsure('candidates-disagree', mbYear);
  }

  if (hits[0].year !== mbYear) {
    return unsure('no-clear-earliest', mbYear);
  }

  return { status: 'ok', year: mbYear, mbYear };
};
