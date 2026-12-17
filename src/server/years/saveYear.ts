import type { YearEntry } from '../../shared/years';

export type YearSave = {
  year: number;
  confirmed: boolean;
};

type YearState = { entry: YearEntry | undefined; csvYear: number | undefined; shown: number };

/** The MusicBrainz check doubted the CSV year and has a year of its own to offer. */
export const hasConflict = (entry: YearEntry | undefined): boolean =>
  entry?.status === 'unsure' && entry.mbYear !== undefined;

/**
 * Decides what a save does to the year of a song.
 * The MusicBrainz year gives `ok` (MusicBrainz). A confirmed or changed year gives `fixed` (confirmed by hand). A
 * conflict that is neither is refused. An unchanged year without the box changes nothing. Neither does an unchanged
 * year of a song with no year in its file (`csvYear` undefined): that year is Spotify's, and the app does not keep it.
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
