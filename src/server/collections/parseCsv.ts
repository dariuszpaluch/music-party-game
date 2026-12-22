import { parse } from 'csv-parse/sync';

import { withStrongerYear } from './songYear';

/** The word in the `status` column. `confirmed`: the host chose the year. */
export type SongYearStatus = 'confirmed';

/** An empty `title` or `artist`, or no `year`: the file does not have it. No `yearStatus`: the year is not checked. */
export type CollectionFileRow = {
  spotifyId: string;
  title: string;
  artist: string;
  year: number | undefined;
  yearStatus: SongYearStatus | undefined;
};

export const STATUS_COLUMN = 'status';

const TRACK_LINK = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]+)(?:[?#].*)?$/;
const YEAR = /^\d{4}$/;

export const spotifyIdOf = (link: string): string | undefined => TRACK_LINK.exec(link)?.[1];

const READER_OPTIONS = { skip_empty_lines: true, trim: true, bom: true, relax_column_count: true } as const;

const columnNames = (header: string[]): string[] => header.map((name) => name.trim().toLowerCase());

/** The cells of every row as the game reads them, with the header apart. Throws when the CSV is malformed. */
export const readCsvCells = (text: string): { names: string[]; rows: string[][] } => {
  const [header = [], ...rows] = parse(text, READER_OPTIONS) as string[][];

  return { names: columnNames(header), rows };
};

const yearStatusOf = (text: string): SongYearStatus | undefined => (text === 'confirmed' ? text : undefined);

/**
 * Only the Spotify song link is required. A row without it, or with a year that is not four digits, is left out and
 * counted in `skipped`. The first row of a repeated song wins, with the strongest year of its rows.
 * Throws when the CSV is malformed.
 */
export const parseCollectionCsv = (text: string): { rows: CollectionFileRow[]; skipped: number } => {
  const records = parse(text, {
    ...READER_OPTIONS,
    columns: columnNames,
  }) as Record<string, string | undefined>[];
  const bySpotifyId = new Map<string, CollectionFileRow>();
  let skipped = 0;
  records.forEach(({ artist = '', title = '', year = '', spotify = '', [STATUS_COLUMN]: status = '' }) => {
    const spotifyId = spotifyIdOf(spotify);

    if (!spotifyId || (year !== '' && !YEAR.test(year))) {
      skipped += 1;

      return;
    }

    const row = {
      spotifyId,
      title,
      artist,
      year: year === '' ? undefined : Number(year),
      yearStatus: yearStatusOf(status),
    };
    const first = bySpotifyId.get(spotifyId);
    bySpotifyId.set(spotifyId, first ? withStrongerYear(first, row) : row);
  });

  return { rows: [...bySpotifyId.values()], skipped };
};
