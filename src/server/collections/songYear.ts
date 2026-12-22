import type { CollectionFileRow } from './parseCsv';

/**
 * The words of the `status` column, the strongest first. `confirmed`: the host chose the year. `auto-confirmed`: the
 * Year check confirmed it. `to-confirm`: the host must look.
 */
export const SONG_YEAR_STATUSES = ['confirmed', 'auto-confirmed', 'to-confirm'] as const;
export type SongYearStatus = (typeof SONG_YEAR_STATUSES)[number];

/**
 * What a Year check or the host writes into every row of a song. No `yearStatus`: the year is not checked. No
 * `proposedMusicBrainz`: MusicBrainz has no other year for the song, or no match.
 */
export type SongYear = {
  year: number;
  yearStatus: SongYearStatus | undefined;
  proposedMusicBrainz: number | undefined;
};

/** The host must decide the year. False for a row without a year: the file has none to keep. */
export const isUnsureYear = ({ year, yearStatus }: CollectionFileRow): boolean =>
  year !== undefined && yearStatus === 'to-confirm';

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

  if (row.year !== other.year) {
    return row.year < other.year;
  }

  return (row.proposedMusicBrainz ?? Infinity) < (other.proposedMusicBrainz ?? Infinity);
};

/**
 * Gives `row` the year, the status and the Proposed year of `other` when they are stronger. A row without a year is the
 * weakest. Of two rows with the same year and status, the one with a Proposed year is stronger, then the earliest
 * Proposed year.
 */
export const withStrongerYear = (row: CollectionFileRow, other: CollectionFileRow): CollectionFileRow =>
  hasStrongerYear(other, row)
    ? {
        ...row,
        year: other.year,
        yearStatus: other.yearStatus,
        proposedMusicBrainz: other.proposedMusicBrainz,
      }
    : row;

const hasSongYear = (row: CollectionFileRow, songYear: SongYear): boolean =>
  row.year === songYear.year &&
  row.yearStatus === songYear.yearStatus &&
  row.proposedMusicBrainz === songYear.proposedMusicBrainz;

/**
 * The year, the status and the Proposed year of the strongest row of each song, by Spotify id. A song without a year is
 * left out.
 */
export const findSongYears = (rows: readonly CollectionFileRow[]): Map<string, SongYear> => {
  const strongest = new Map<string, CollectionFileRow>();
  rows.forEach((row) => strongest.set(row.spotifyId, withStrongerYear(strongest.get(row.spotifyId) ?? row, row)));

  return new Map(
    [...strongest].flatMap(([spotifyId, { year, yearStatus, proposedMusicBrainz }]) =>
      year === undefined ? [] : [[spotifyId, { year, yearStatus, proposedMusicBrainz }] as const],
    ),
  );
};

/**
 * The songs that have a row with another year, status or Proposed year than their strongest row. `rows` holds
 * every row, with repeats.
 * A song in `skippedConfirmed` is left out: the host confirmed a year that the game cannot read, so no row is the one to
 * copy.
 */
export const findUnevenSongs = (
  rows: readonly CollectionFileRow[],
  skippedConfirmed: readonly string[],
): Map<string, SongYear> => {
  const songYears = findSongYears(rows);
  skippedConfirmed.forEach((spotifyId) => songYears.delete(spotifyId));
  const unevenRows = rows.filter((row) => {
    const songYear = songYears.get(row.spotifyId);

    return songYear && !hasSongYear(row, songYear);
  });

  return new Map(unevenRows.map(({ spotifyId }) => [spotifyId, songYears.get(spotifyId)!]));
};

/**
 * Gives every row the one year of its song, with its status and Proposed year: those of the strongest row in all
 * `collections`.
 */
export const withSongYears = <T extends { rows: CollectionFileRow[] }>(collections: readonly T[]): T[] => {
  const songYears = findSongYears(collections.flatMap(({ rows }) => rows));

  return collections.map((collection) => ({
    ...collection,
    rows: collection.rows.map((row) => ({ ...row, ...songYears.get(row.spotifyId) })),
  }));
};
