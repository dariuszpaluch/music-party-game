import { parse } from 'csv-parse/sync';

import { withStrongerYear } from './songYear';

/** An empty `title` or `artist`, or no `year`: the file does not have it. `isYearConfirmed`: the host set the year. */
export type CollectionFileRow = {
  spotifyId: string;
  title: string;
  artist: string;
  year: number | undefined;
  isYearConfirmed: boolean;
};

/** The column of the mark the host sets with a Confirmed year. Any value but an empty one is the mark. */
export const YEAR_CHECKED_COLUMN = 'year_checked';

const TRACK_LINK = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]+)(?:[?#].*)?$/;
const YEAR = /^\d{4}$/;

export const spotifyIdOf = (link: string): string | undefined => TRACK_LINK.exec(link)?.[1];

/**
 * Only the Spotify song link is required. A row without it, or with a year that is not four digits, is left out and
 * counted in `skipped`. The first row of a repeated song wins, with the strongest year of its rows.
 * Throws when the CSV is malformed.
 */
export const parseCollectionCsv = (text: string): { rows: CollectionFileRow[]; skipped: number } => {
  const records = parse(text, {
    columns: (names: string[]) => names.map((name) => name.trim().toLowerCase()),
    skip_empty_lines: true,
    trim: true,
    bom: true,
    relax_column_count: true,
  }) as Record<string, string | undefined>[];
  const bySpotifyId = new Map<string, CollectionFileRow>();
  let skipped = 0;
  records.forEach(({ artist = '', title = '', year = '', spotify = '', [YEAR_CHECKED_COLUMN]: mark = '' }) => {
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
      isYearConfirmed: mark !== '',
    };
    const first = bySpotifyId.get(spotifyId);
    bySpotifyId.set(spotifyId, first ? withStrongerYear(first, row) : row);
  });

  return { rows: [...bySpotifyId.values()], skipped };
};
