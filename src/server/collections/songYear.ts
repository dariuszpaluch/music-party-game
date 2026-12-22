import type { CollectionFileRow } from './parseCsv';

const hasStrongerYear = (row: CollectionFileRow, other: CollectionFileRow): boolean => {
  if (row.year === undefined) {
    return false;
  }

  if (other.year === undefined) {
    return true;
  }

  if (row.isYearConfirmed !== other.isYearConfirmed) {
    return row.isYearConfirmed;
  }

  return row.year < other.year;
};

/** Gives `row` the year and the mark of `other` when they are stronger. A row without a year is the weakest. */
export const withStrongerYear = (row: CollectionFileRow, other: CollectionFileRow): CollectionFileRow =>
  hasStrongerYear(other, row) ? { ...row, year: other.year, isYearConfirmed: other.isYearConfirmed } : row;

/** Gives every row the one year of its song: the year of the strongest row in all `collections`. */
export const withSongYears = <T extends { rows: CollectionFileRow[] }>(collections: readonly T[]): T[] => {
  const strongest = new Map<string, CollectionFileRow>();
  collections
    .flatMap(({ rows }) => rows)
    .forEach((row) => strongest.set(row.spotifyId, withStrongerYear(row, strongest.get(row.spotifyId) ?? row)));

  return collections.map((collection) => ({
    ...collection,
    rows: collection.rows.map((row) => withStrongerYear(row, strongest.get(row.spotifyId)!)),
  }));
};
