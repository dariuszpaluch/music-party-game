import type { UnsureReason, YearEntry } from '../../shared/years';
import { artistMatches, normalizeTitle } from '../text/normalize';
import type { MbRecording } from './musicBrainz';

/** A search hit counts only with at least this MusicBrainz score (0-100). */
const MIN_SCORE = 90;
/** Years of the matching hits may differ this much and still count as one answer. */
const MAX_SPREAD = 2;
/** A gap this big between the CSV year and the MusicBrainz year needs the matches to confirm it. */
const MAX_PLAIN_GAP = 10;

type Match = MbRecording & { year: number };

/** What the check decides about one track. */
export type Verdict = Pick<YearEntry, 'status' | 'year' | 'mbYear' | 'reason'>;

/**
 * Keeps the search hits that are this song: a high score, the same cleaned title, the same main artist, a date.
 * @param song - Title and artist from the CSV.
 * @param recordings - MusicBrainz search hits.
 * @returns the matching hits, best score first.
 */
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

/**
 * Finds the original year of a track and says whether it can be trusted.
 * The year is the earliest date among the matching hits. It is unsure when:
 * there is no matching hit (`no-match`); it is later than the CSV year, because an original cannot come after its
 * Spotify release (`later-than-csv`); the CSV year is more than 10 years later and only one hit holds the earliest
 * year (`candidates-disagree`); or the hits spread over more than 2 years and the best-scoring hit is not the
 * earliest one (`no-clear-earliest`). A single matching hit more than 10 years before the CSV year is unsure too (`single-hit-far`; this check comes before the spread check). A big gap that two or more hits confirm is a real remaster or compilation: ok.
 * The CSV year as the earliest match is always ok. An unsure track keeps the CSV year until the host fixes it.
 * @param song - Title and artist from the CSV.
 * @param csvYear - Year from the CSV.
 * @param recordings - MusicBrainz search hits.
 * @returns the verdict.
 */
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
  if (hits.length === 0) return unsure('no-match');
  const years = hits.map(({ year }) => year);
  const mbYear = Math.min(...years);
  if (mbYear > csvYear) return unsure('later-than-csv', mbYear);
  // MusicBrainz confirms the CSV year as the earliest; later covers and live versions do not matter
  if (mbYear === csvYear) return { status: 'ok', year: mbYear, mbYear };
  // Before the spread check: one lone hit has no spread, but it cannot confirm a big gap either
  if (hits.length === 1 && csvYear - mbYear > MAX_PLAIN_GAP) return unsure('single-hit-far', mbYear);
  if (Math.max(...years) - mbYear <= MAX_SPREAD) return { status: 'ok', year: mbYear, mbYear };
  if (csvYear - mbYear > MAX_PLAIN_GAP && years.filter((year) => year === mbYear).length < 2) {
    return unsure('candidates-disagree', mbYear);
  }
  if (hits[0].year !== mbYear) return unsure('no-clear-earliest', mbYear);
  return { status: 'ok', year: mbYear, mbYear };
};
