import type { UnsureReason } from '../../shared/years';
import { artistMatches, normalizeTitle } from '../text/normalize';
import type { MbRecording } from './musicBrainz';

const MIN_SCORE = 90;
const MAX_SPREAD = 2;
const MAX_PLAIN_GAP = 10;

type Match = MbRecording & { year: number };

export type Verdict = {
  status: 'ok' | 'unsure';
  year: number;
  originalYear?: number;
  reason?: UnsureReason;
};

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

/** The reasons for `unsure` are in `UnsureReason`. An unsure verdict keeps the collection year until the host fixes it. */
export const assessYear = (
  song: { title: string; artist: string },
  collectionYear: number,
  recordings: readonly MbRecording[],
): Verdict => {
  const unsure = (reason: UnsureReason, originalYear?: number): Verdict => ({
    status: 'unsure',
    year: collectionYear,
    reason,
    originalYear,
  });
  const hits = matching(song, recordings);

  if (hits.length === 0) {
    return unsure('no-match');
  }

  const years = hits.map(({ year }) => year);
  const originalYear = Math.min(...years);

  if (originalYear > collectionYear) {
    return unsure('later-than-collection', originalYear);
  }

  const collectionYearIsTheEarliestMatch = originalYear === collectionYear;

  if (collectionYearIsTheEarliestMatch) {
    return { status: 'ok', year: originalYear, originalYear };
  }

  const loneHitFarFromCollectionYear = hits.length === 1 && collectionYear - originalYear > MAX_PLAIN_GAP;

  if (loneHitFarFromCollectionYear) {
    return unsure('single-hit-far', originalYear);
  }

  if (Math.max(...years) - originalYear <= MAX_SPREAD) {
    return { status: 'ok', year: originalYear, originalYear };
  }

  if (collectionYear - originalYear > MAX_PLAIN_GAP && years.filter((year) => year === originalYear).length < 2) {
    return unsure('candidates-disagree', originalYear);
  }

  if (hits[0].year !== originalYear) {
    return unsure('no-clear-earliest', originalYear);
  }

  return { status: 'ok', year: originalYear, originalYear };
};
