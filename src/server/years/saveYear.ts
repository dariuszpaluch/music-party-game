import type { YearEntry } from '../../shared/years';

/** What the host sends for the year of a song. */
export type YearSave = {
  /** The year the host typed or picked. */
  year: number;
  /** The "Potwierdź dane" box. */
  confirmed: boolean;
};

/** The saved entry of the song as it is now, the CSV year and the year a card shows now. */
type YearState = { entry: YearEntry | undefined; csvYear: number; shown: number };

/**
 * Whether the year is a conflict: the MusicBrainz check doubted the CSV year and has a year of its own to offer.
 * @param entry - The saved year entry, if any.
 * @returns true until the host picks the MusicBrainz year or confirms the data.
 */
export const hasConflict = (entry: YearEntry | undefined): boolean =>
  entry?.status === 'unsure' && entry.mbYear !== undefined;

/**
 * Decides what a save does to the year of a song.
 * The MusicBrainz year gives `ok` (MusicBrainz). A confirmed or changed year gives `fixed` (confirmed by hand). A
 * conflict that is neither is refused. An unchanged year without the box changes nothing.
 * @param state - The entry now, the CSV year and the year shown now (it can be a printed or hand-fixed one).
 * @param save - The year and the box.
 * @returns the new entry, `undefined` when nothing changes, or `'conflict'` when the save is refused.
 */
export const saveYear = (
  { entry, csvYear, shown }: YearState,
  { year, confirmed }: YearSave,
): YearEntry | 'conflict' | undefined => {
  if (entry?.mbYear === year) return { ...entry, csvYear, year, status: 'ok', reason: undefined };
  if (hasConflict(entry) && !confirmed) return 'conflict';
  if (year === shown && !confirmed) return undefined;
  return { csvYear, mbYear: entry?.mbYear, year, status: 'fixed' };
};
