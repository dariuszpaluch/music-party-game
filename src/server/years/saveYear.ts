import type { YearEntry } from '../../shared/years';

export type YearSave = {
  year: number;
  confirmed: boolean;
};

type YearState = { entry: YearEntry | undefined; csvYear: number | undefined; shown: number };

export const hasConflict = (entry: YearEntry | undefined): boolean =>
  entry?.status === 'unsure' && entry.mbYear !== undefined;

/**
 * Returns `undefined` when the save changes nothing, `'conflict'` for an unresolved conflict. An unchanged year of a
 * song with no year in its file (`csvYear` undefined) changes nothing: that year is Spotify's and is not kept.
 */
export const saveYear = (
  { entry, csvYear, shown }: YearState,
  { year, confirmed }: YearSave,
): YearEntry | 'conflict' | undefined => {
  if (entry?.mbYear === year) {
    return { ...entry, csvYear, year, status: 'ok', reason: undefined };
  }

  if (hasConflict(entry) && !confirmed) {
    return 'conflict';
  }

  if (year === shown && (!confirmed || csvYear === undefined)) {
    return undefined;
  }

  return { csvYear, mbYear: entry?.mbYear, year, status: 'fixed' };
};
