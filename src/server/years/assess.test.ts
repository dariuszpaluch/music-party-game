import { assessYear } from './assess';
import type { MbRecording } from './musicBrainz';

const rec = (title: string, artist: string, year: number | undefined, score = 100): MbRecording => ({
  title,
  artist,
  year,
  score,
});
const song = { title: 'The Whole of the Moon - 2004 Remaster', artist: 'The Waterboys' };

describe('assessYear', () => {
  it('is ok when the matches agree: the earliest year wins over the remaster year', () => {
    const verdict = assessYear(song, 2004, [
      rec('The Whole of the Moon', 'The Waterboys', 1985),
      rec('The Whole of the Moon (2004 remaster)', 'The Waterboys', 1985, 98),
      rec('The Whole of the Moon', 'The Waterboys', 2004, 95),
    ]);
    // The 2004 recording is a remaster: two matches confirm 1985 and the best one is the earliest
    expect(verdict).toEqual({ status: 'ok', mbYear: 1985, year: 1985 });
  });

  it('is ok with a big gap when the matches agree with each other (a real remaster or compilation)', () => {
    const verdict = assessYear({ title: 'Heroes', artist: 'David Bowie' }, 2017, [
      rec('Heroes', 'David Bowie', 1977),
      rec('Heroes', 'David Bowie', 1978, 97),
    ]);
    expect(verdict).toMatchObject({ status: 'ok', mbYear: 1977, year: 1977 });
  });

  it('is unsure without a matching candidate: other title, other artist, low score or no date', () => {
    const verdict = assessYear(song, 1985, [
      rec('Other Song', 'The Waterboys', 1985),
      rec('The Whole of the Moon', 'Someone Else', 1985),
      rec('The Whole of the Moon', 'The Waterboys', 1985, 60),
      rec('The Whole of the Moon', 'The Waterboys', undefined),
    ]);
    expect(verdict).toEqual({ status: 'unsure', year: 1985, reason: 'no-match' });
  });

  it('is unsure when MusicBrainz is later than the CSV year', () => {
    const verdict = assessYear(song, 1985, [rec('The Whole of the Moon', 'The Waterboys', 1990)]);
    expect(verdict).toEqual({ status: 'unsure', year: 1985, mbYear: 1990, reason: 'later-than-csv' });
  });

  it('is unsure when the gap is over 10 years and only one match holds the earliest year', () => {
    const verdict = assessYear(song, 2015, [
      rec('The Whole of the Moon', 'The Waterboys', 1985),
      rec('The Whole of the Moon', 'The Waterboys', 2004),
    ]);
    expect(verdict).toEqual({ status: 'unsure', year: 2015, mbYear: 1985, reason: 'candidates-disagree' });
  });

  it('is unsure when one single match is more than 10 years before the CSV year', () => {
    const verdict = assessYear(song, 2015, [rec('The Whole of the Moon', 'The Waterboys', 1985)]);
    expect(verdict).toEqual({ status: 'unsure', year: 2015, mbYear: 1985, reason: 'single-hit-far' });
  });

  it('is ok with one single match up to 10 years before the CSV year', () => {
    const verdict = assessYear(song, 1995, [rec('The Whole of the Moon', 'The Waterboys', 1985)]);
    expect(verdict).toEqual({ status: 'ok', year: 1985, mbYear: 1985 });
  });

  it('is unsure when the years spread over 2 and the best match is not the earliest', () => {
    const verdict = assessYear(song, 1999, [
      rec('The Whole of the Moon', 'The Waterboys', 1996, 100),
      rec('The Whole of the Moon', 'The Waterboys', 1990, 92),
    ]);
    expect(verdict).toEqual({ status: 'unsure', year: 1999, mbYear: 1990, reason: 'no-clear-earliest' });
  });

  it('tolerates a spread of 2 years', () => {
    const verdict = assessYear(song, 1999, [
      rec('The Whole of the Moon', 'The Waterboys', 1997, 100),
      rec('The Whole of the Moon', 'The Waterboys', 1995, 92),
    ]);
    expect(verdict).toMatchObject({ status: 'ok', year: 1995 });
  });

  it('is ok when the earliest match is the CSV year, even if later covers and live versions spread wide', () => {
    const verdict = assessYear({ title: 'Highway to Hell', artist: 'AC/DC' }, 1979, [
      rec('Highway to Hell', 'AC/DC', 2003, 100),
      rec('Highway to Hell', 'AC/DC', 1979, 99),
      rec('Highway to Hell', 'AC/DC', 1992, 95),
    ]);
    expect(verdict).toEqual({ status: 'ok', mbYear: 1979, year: 1979 });
  });

  it('is ok when the MusicBrainz year equals the CSV year', () => {
    const candidates: MbRecording[] = [rec('Bawmy się', 'Mega Dance', 2015)];
    expect(assessYear({ title: 'Bawmy Się ( Radio Edit)', artist: 'Mega Dance' }, 2015, candidates)).toEqual({
      status: 'ok',
      mbYear: 2015,
      year: 2015,
    });
  });
});
