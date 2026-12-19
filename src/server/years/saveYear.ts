import type { YearEntry } from '../../shared/years';

export type YearSave = {
  year: number;
  confirmed: boolean;
};

type YearState = { entry: YearEntry | undefined; collectionYear: number | undefined; shown: number };

export const hasConflict = (entry: YearEntry | undefined): boolean =>
  entry?.status === 'unsure' && entry.originalYear !== undefined;

/**
 * Returns `undefined` when the save changes nothing, `'conflict'` for an unresolved conflict. An unchanged year of a
 * song with no year in its file (`collectionYear` undefined) changes nothing: that year is Spotify's and is not kept.
 */
export const saveYear = (
  { entry, collectionYear, shown }: YearState,
  { year, confirmed }: YearSave,
): YearEntry | 'conflict' | undefined => {
  if (entry?.originalYear === year) {
    return { ...entry, collectionYear, year, status: 'ok', reason: undefined };
  }

  if (hasConflict(entry) && !confirmed) {
    return 'conflict';
  }

  if (year === shown && (!confirmed || collectionYear === undefined)) {
    return undefined;
  }

  return { collectionYear, originalYear: entry?.originalYear, year, status: 'fixed' };
};
