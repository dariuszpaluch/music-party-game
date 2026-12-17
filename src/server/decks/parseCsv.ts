import { parse } from 'csv-parse/sync';

/** A row of a deck file. An empty `title` or `artist` and no `year`: the file does not have it, Spotify gives it in a game. */
export type DeckRow = { trackId: string; title: string; artist: string; year: number | undefined };

const TRACK_LINK = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]+)(?:[?#].*)?$/;
const YEAR = /^\d{4}$/;

/**
 * Only the Spotify track link is required. A row without it, or with a year that is not four digits (a typo, not an
 * empty cell), is left out and counted. Other columns are ignored. A track repeated in the file counts once (the
 * first row wins). Column names ignore case. Throws when the CSV is malformed.
 */
export const parseEditionCsv = (text: string): { rows: DeckRow[]; skipped: number; printed: boolean } => {
  const records = parse(text, {
    columns: (names: string[]) => names.map((name) => name.trim().toLowerCase()),
    skip_empty_lines: true,
    trim: true,
    bom: true,
    relax_column_count: true,
  }) as Record<string, string | undefined>[];
  const rows: DeckRow[] = [];
  const seen = new Set<string>();
  let repeated = 0;
  records.forEach(({ artist = '', title = '', year = '', spotify = '' }) => {
    const trackId = TRACK_LINK.exec(spotify)?.[1];

    if (!trackId || (year !== '' && !YEAR.test(year))) {
      return;
    }

    if (seen.has(trackId)) {
      repeated += 1;

      return;
    }

    seen.add(trackId);
    rows.push({ trackId, title, artist, year: year === '' ? undefined : Number(year) });
  });

  return {
    rows,
    skipped: records.length - rows.length - repeated,
    printed: records.length > 0 && records.every(({ year_source }) => year_source === 'card'),
  };
};
