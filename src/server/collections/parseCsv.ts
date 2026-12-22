import { parse } from 'csv-parse/sync';

/** An empty `title` or `artist`, or no `year`: the file does not have it. `isYearFixed`: the host set the year. */
export type CollectionFileRow = {
  spotifyId: string;
  title: string;
  artist: string;
  year: number | undefined;
  isYearFixed: boolean;
};

/** The column of the mark the host sets with a Fixed year. Any value but an empty one is the mark. */
export const YEAR_CHECKED_COLUMN = 'year_checked';

const TRACK_LINK = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]+)(?:[?#].*)?$/;
const YEAR = /^\d{4}$/;

export const spotifyIdOf = (link: string): string | undefined => TRACK_LINK.exec(link)?.[1];

/**
 * Only the Spotify song link is required. A row without it, or with a year that is not four digits, is left out and
 * counted in `skipped`. The first row of a repeated song wins. Throws when the CSV is malformed.
 */
export const parseCollectionCsv = (text: string): { rows: CollectionFileRow[]; skipped: number; printed: boolean } => {
  const records = parse(text, {
    columns: (names: string[]) => names.map((name) => name.trim().toLowerCase()),
    skip_empty_lines: true,
    trim: true,
    bom: true,
    relax_column_count: true,
  }) as Record<string, string | undefined>[];
  const rows: CollectionFileRow[] = [];
  const seen = new Set<string>();
  let repeated = 0;
  records.forEach(({ artist = '', title = '', year = '', spotify = '', [YEAR_CHECKED_COLUMN]: mark = '' }) => {
    const spotifyId = spotifyIdOf(spotify);

    if (!spotifyId || (year !== '' && !YEAR.test(year))) {
      return;
    }

    if (seen.has(spotifyId)) {
      repeated += 1;

      return;
    }

    seen.add(spotifyId);
    rows.push({
      spotifyId,
      title,
      artist,
      year: year === '' ? undefined : Number(year),
      isYearFixed: mark !== '',
    });
  });

  return {
    rows,
    skipped: records.length - rows.length - repeated,
    printed: records.length > 0 && records.every(({ year_source }) => year_source === 'card'),
  };
};
