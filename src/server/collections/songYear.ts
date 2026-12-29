import type { SongSources } from '../../shared/collections';
import type { AiAnswer, ProposedMusicBrainz } from '../../shared/years';

/**
 * The Year statuses, the strongest first. `confirmed`: the host chose the year. `auto-confirmed`: the Year check
 * confirmed it. `to-confirm`: the host must look.
 */
export const SONG_YEAR_STATUSES = ['confirmed', 'auto-confirmed', 'to-confirm'] as const;
export type SongYearStatus = (typeof SONG_YEAR_STATUSES)[number];

/**
 * What a Year check or the host writes into every row of a song. No `yearStatus`: the year is not checked. No
 * `proposedMusicBrainz`: MusicBrainz has no other year for the song, or no match. No `proposedAi`: AI was not asked.
 */
export type SongYear = {
  year: number;
  yearStatus: SongYearStatus | undefined;
  proposedMusicBrainz: ProposedMusicBrainz | undefined;
  proposedAi: AiAnswer | undefined;
};

/** An empty `title` or `artist`, or no `year`: the file does not have it. The other fields are as in `SongYear`. */
export type CollectionFileRow = Omit<SongYear, 'year'> & {
  songId: string;
  sources: SongSources;
  title: string;
  artist: string;
  year: number | undefined;
};

/** The host or a Year check settled the year, or the host must decide it. */
export const hasYearStatus = ({ yearStatus }: CollectionFileRow): boolean => yearStatus !== undefined;

/** The host chose the year or a Year check confirmed it. */
export const isConfirmedYear = ({ year, yearStatus }: CollectionFileRow): boolean =>
  year !== undefined && (yearStatus === 'confirmed' || yearStatus === 'auto-confirmed');

/** The host must decide the year. False for a row without a year: the file has none to keep. */
export const isUnsureYear = ({ year, yearStatus }: CollectionFileRow): boolean =>
  year !== undefined && yearStatus === 'to-confirm';

/** The file has only the AI answer: the song still waits for MusicBrainz. */
export const hasOnlyAiAnswer = (row: CollectionFileRow): boolean =>
  isUnsureYear(row) && row.proposedMusicBrainz === 'pending';

/**
 * The year that a game uses. For an Unsure year it is the Proposed year of MusicBrainz, then the one of AI, then the
 * Collection year. For any other song it is the Collection year. Undefined: the file has no year.
 */
export const findGameYear = (row: CollectionFileRow): number | undefined => {
  if (!isUnsureYear(row)) {
    return row.year;
  }

  return [row.proposedMusicBrainz, row.proposedAi].find((answer) => typeof answer === 'number') ?? row.year;
};

/** The order of the Song list: by the year that a game uses, then by title. */
export const compareInListOrder = (
  song: { year: number; title: string },
  other: { year: number; title: string },
): number => song.year - other.year || song.title.localeCompare(other.title);

/** The file has the result of a Year check, and the host did not confirm the year since. */
export const hasCheckResult = (row: CollectionFileRow): boolean =>
  row.yearStatus === 'auto-confirmed' || isUnsureYear(row);

/** The file has a check result that waits for no answer of MusicBrainz. Only another finished result may replace it. */
export const hasFinishedResult = ({
  yearStatus,
  proposedMusicBrainz,
}: Pick<CollectionFileRow, 'yearStatus' | 'proposedMusicBrainz'>): boolean =>
  yearStatus === 'auto-confirmed' || (yearStatus === 'to-confirm' && proposedMusicBrainz !== 'pending');

const rankOf = (status: SongYearStatus | undefined): number =>
  status ? SONG_YEAR_STATUSES.indexOf(status) : SONG_YEAR_STATUSES.length;

const orderOfMusicBrainz = (proposed: ProposedMusicBrainz | undefined): number =>
  proposed === 'pending' ? Infinity : (proposed ?? Number.MAX_SAFE_INTEGER);

const orderOfAi = (proposed: AiAnswer | undefined): number => {
  if (proposed === undefined) {
    return Infinity;
  }

  return proposed === 'unknown' ? Number.MAX_SAFE_INTEGER : proposed;
};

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

  if (hasOnlyAiAnswer(row) !== hasOnlyAiAnswer(other)) {
    return hasOnlyAiAnswer(other);
  }

  if (row.year !== other.year) {
    return row.year < other.year;
  }

  if (row.proposedMusicBrainz !== other.proposedMusicBrainz) {
    return orderOfMusicBrainz(row.proposedMusicBrainz) < orderOfMusicBrainz(other.proposedMusicBrainz);
  }

  return orderOfAi(row.proposedAi) < orderOfAi(other.proposedAi);
};

const withStrongerYear = (row: CollectionFileRow, other: CollectionFileRow): CollectionFileRow =>
  hasStrongerYear(other, row)
    ? {
        ...row,
        year: other.year,
        yearStatus: other.yearStatus,
        proposedMusicBrainz: other.proposedMusicBrainz,
        proposedAi: other.proposedAi,
      }
    : row;

const withSourcesOf = (other: CollectionFileRow, row: CollectionFileRow): CollectionFileRow => ({
  ...row,
  sources: { ...other.sources, ...row.sources },
});

/**
 * One row for each song: the first one, with the year, the status and the Proposed years of the strongest repeat. A row
 * without a year is the weakest. Then the strongest Year status wins. Of two `to-confirm` rows, a finished one beats one
 * with `pending`, whatever the year. Then the earliest year wins. Of two rows with the same year and status, the one
 * with a Proposed year of MusicBrainz is stronger, then the earliest one. No match comes after every year. Then the same
 * for AI, where `unknown` comes after every year. A repeat adds a source that the rows before it do
 * not have.
 */
export const mergeRepeats = (rows: readonly CollectionFileRow[]): CollectionFileRow[] => {
  const bySongId = new Map<string, CollectionFileRow>();
  rows.forEach((row) => {
    const first = bySongId.get(row.songId);
    bySongId.set(row.songId, first ? withSourcesOf(row, withStrongerYear(first, row)) : row);
  });

  return [...bySongId.values()];
};

const hasSongYear = (row: CollectionFileRow, songYear: SongYear): boolean =>
  row.year === songYear.year &&
  row.yearStatus === songYear.yearStatus &&
  row.proposedMusicBrainz === songYear.proposedMusicBrainz &&
  row.proposedAi === songYear.proposedAi;

/**
 * The year, the status and the Proposed years of the strongest row of each song, by Song id. A song without a year is
 * left out.
 */
export const findSongYears = (rows: readonly CollectionFileRow[]): Map<string, SongYear> =>
  new Map(
    mergeRepeats(rows).flatMap(({ songId, year, yearStatus, proposedMusicBrainz, proposedAi }) =>
      year === undefined ? [] : [[songId, { year, yearStatus, proposedMusicBrainz, proposedAi }] as const],
    ),
  );

/**
 * The ids of the songs with `confirmed` rows of different years. Only the host can say which one is right. A row
 * without a year does not count.
 */
export const findDisputedSongs = (rows: readonly CollectionFileRow[]): string[] => {
  const confirmedYears = new Map<string, number>();
  const disputed = new Set<string>();

  for (const { songId, year, yearStatus } of rows) {
    if (year === undefined || yearStatus !== 'confirmed') {
      continue;
    }

    if ((confirmedYears.get(songId) ?? year) !== year) {
      disputed.add(songId);
    }

    confirmedYears.set(songId, year);
  }

  return [...disputed];
};

/**
 * The songs that have a row with another year, status or Proposed year than their strongest row. `rows` holds
 * every row, with repeats.
 * A song in `skippedConfirmed` is left out: the host confirmed a year that the game cannot read, so no row is the one to
 * copy. A song of `findDisputedSongs` is left out too.
 */
export const findUnevenSongs = (
  rows: readonly CollectionFileRow[],
  skippedConfirmed: readonly string[],
): Map<string, SongYear> => {
  const songYears = findSongYears(rows);
  [...skippedConfirmed, ...findDisputedSongs(rows)].forEach((songId) => songYears.delete(songId));
  const unevenRows = rows.filter((row) => {
    const songYear = songYears.get(row.songId);

    return songYear && !hasSongYear(row, songYear);
  });

  return new Map(unevenRows.map(({ songId }) => [songId, songYears.get(songId)!]));
};

/**
 * Gives every row the one year of its song, with its status and Proposed year: those of the strongest row in all
 * `collections`.
 */
export const withSongYears = <T extends { rows: CollectionFileRow[] }>(collections: readonly T[]): T[] => {
  const songYears = findSongYears(collections.flatMap(({ rows }) => rows));

  return collections.map((collection) => ({
    ...collection,
    rows: collection.rows.map((row) => ({ ...row, ...songYears.get(row.songId) })),
  }));
};

/**
 * Gives every row the sources of its song in all `collections`. A row keeps its own Song file when another row names a
 * different one.
 */
export const withSongSources = <T extends { rows: CollectionFileRow[] }>(collections: readonly T[]): T[] => {
  const songs = new Map(mergeRepeats(collections.flatMap(({ rows }) => rows)).map((song) => [song.songId, song]));

  return collections.map((collection) => ({
    ...collection,
    rows: collection.rows.map((row) => withSourcesOf(songs.get(row.songId) ?? row, row)),
  }));
};
