import type { CollectionFileRow } from './parseCsv';

/**
 * The words of the `status` column, the strongest first. `confirmed`: the host chose the year. `auto-confirmed`: the
 * Year check confirmed it. `to-confirm`: the host must look.
 */
export const SONG_YEAR_STATUSES = ['confirmed', 'auto-confirmed', 'to-confirm'] as const;
export type SongYearStatus = (typeof SONG_YEAR_STATUSES)[number];

/** What a Year check or the host writes into every row of a song. No `yearStatus`: the year is not checked. */
export type SongYear = { year: number; yearStatus: SongYearStatus | undefined };

const rankOf = (status: SongYearStatus | undefined): number =>
  status ? SONG_YEAR_STATUSES.indexOf(status) : SONG_YEAR_STATUSES.length;

const hasStrongerYear = (row: CollectionFileRow, other: CollectionFileRow): boolean => {
  if (row.year === undefined) {
    return false;
  }

  if (other.year === undefined) {
    return true;
  }

  if (row.yearStatus !== other.yearStatus) {
    return rankOf(row.yearStatus) < rankOf(other.yearStatus);
  }

  return row.year < other.year;
};

/** Gives `row` the year and the status of `other` when they are stronger. A row without a year is the weakest. */
export const withStrongerYear = (row: CollectionFileRow, other: CollectionFileRow): CollectionFileRow =>
  hasStrongerYear(other, row) ? { ...row, year: other.year, yearStatus: other.yearStatus } : row;

/** The year and the status of the strongest row of each song, by Spotify id. A song without a year is left out. */
export const findSongYears = (rows: readonly CollectionFileRow[]): Map<string, SongYear> => {
  const strongest = new Map<string, CollectionFileRow>();
  rows.forEach((row) => strongest.set(row.spotifyId, withStrongerYear(strongest.get(row.spotifyId) ?? row, row)));

  return new Map(
    [...strongest].flatMap(([spotifyId, { year, yearStatus }]) =>
      year === undefined ? [] : [[spotifyId, { year, yearStatus }] as const],
    ),
  );
};

/**
 * The songs that have a row with another year or status than their strongest row. `rows` holds every row, with repeats.
 * A song in `skippedConfirmed` is left out: the host confirmed a year that the game cannot read, so no row is the one to
 * copy.
 */
export const findUnevenSongs = (
  rows: readonly CollectionFileRow[],
  skippedConfirmed: readonly string[],
): Map<string, SongYear> => {
  const songYears = findSongYears(rows);
  skippedConfirmed.forEach((spotifyId) => songYears.delete(spotifyId));
  const unevenRows = rows.filter(({ spotifyId, year, yearStatus }) => {
    const songYear = songYears.get(spotifyId);

    return songYear && (songYear.year !== year || songYear.yearStatus !== yearStatus);
  });

  return new Map(unevenRows.map(({ spotifyId }) => [spotifyId, songYears.get(spotifyId)!]));
};

/** Gives every row the one year of its song: the year of the strongest row in all `collections`. */
export const withSongYears = <T extends { rows: CollectionFileRow[] }>(collections: readonly T[]): T[] => {
  const songYears = findSongYears(collections.flatMap(({ rows }) => rows));

  return collections.map((collection) => ({
    ...collection,
    rows: collection.rows.map((row) => ({ ...row, ...songYears.get(row.spotifyId) })),
  }));
};
