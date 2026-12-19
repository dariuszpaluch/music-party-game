import type { YearEntry } from '../../shared/years';
import { hasConflict, saveYear } from './saveYear';

const conflict: YearEntry = {
  collectionYear: 1997,
  originalYear: 1995,
  year: 1997,
  status: 'unsure',
  reason: 'later-than-collection',
};
const state = (entry?: YearEntry) => ({ entry, collectionYear: 1997, shown: entry?.year ?? 1997 });

describe('hasConflict', () => {
  it('needs an unsure year with a MusicBrainz year', () => {
    expect(hasConflict(conflict)).toBe(true);
    expect(hasConflict({ ...conflict, originalYear: undefined, reason: 'no-match' })).toBe(false);
    expect(hasConflict({ ...conflict, status: 'ok' })).toBe(false);
    expect(hasConflict(undefined)).toBe(false);
  });
});

describe('saveYear', () => {
  it('refuses a conflict that is neither the MusicBrainz year nor confirmed', () => {
    expect(saveYear(state(conflict), { year: 1997, confirmed: false })).toBe('conflict');
    expect(saveYear(state(conflict), { year: 1990, confirmed: false })).toBe('conflict');
  });

  it('takes the MusicBrainz year as ok', () => {
    expect(saveYear(state(conflict), { year: 1995, confirmed: false })).toEqual({
      collectionYear: 1997,
      originalYear: 1995,
      year: 1995,
      status: 'ok',
    });
  });

  it('takes a confirmed conflict as fixed, with the year as it is', () => {
    expect(saveYear(state(conflict), { year: 1997, confirmed: true })).toEqual({
      collectionYear: 1997,
      originalYear: 1995,
      year: 1997,
      status: 'fixed',
    });
  });

  it('fixes a changed year of a song that was never checked', () => {
    expect(saveYear(state(), { year: 1980, confirmed: false })).toEqual({
      collectionYear: 1997,
      originalYear: undefined,
      year: 1980,
      status: 'fixed',
    });
  });

  it('changes nothing for an unchanged year, and fixes it when confirmed', () => {
    expect(saveYear(state(), { year: 1997, confirmed: false })).toBeUndefined();
    expect(saveYear(state(), { year: 1997, confirmed: true })).toMatchObject({ status: 'fixed' });
  });

  it('fixes a printed-card year, and keeps a fixed one while it is unchanged', () => {
    expect(
      saveYear({ entry: undefined, collectionYear: 1999, shown: 1970 }, { year: 1971, confirmed: false }),
    ).toMatchObject({
      year: 1971,
    });
    const fixed: YearEntry = { collectionYear: 1997, year: 1980, status: 'fixed' };
    expect(saveYear(state(fixed), { year: 1980, confirmed: false })).toBeUndefined();
  });

  it('does not keep an unchanged year of a song without a year in its file, also when confirmed', () => {
    const spotify = { entry: undefined, collectionYear: undefined, shown: 1990 };
    expect(saveYear(spotify, { year: 1990, confirmed: true })).toBeUndefined();
    expect(saveYear(spotify, { year: 1991, confirmed: false })).toMatchObject({ year: 1991, status: 'fixed' });
  });
});
