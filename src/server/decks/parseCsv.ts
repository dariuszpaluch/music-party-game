import { parse } from 'csv-parse/sync';

/** A usable CSV row: a Spotify track and a year. */
export type DeckRow = { trackId: string; title: string; artist: string; year: number };

const TRACK_LINK = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]+)(?:[?#].*)?$/;
const YEAR = /^\d{4}$/;

/**
 * Reads one edition file (`card,artist,title,year,year_source,spotify`; quoted fields may hold commas and `""`).
 * A row without a Spotify track link or a four-digit year is left out and counted.
 * @param text - Content of the CSV file.
 * @returns the usable rows and the number of rows left out.
 */
export const parseEditionCsv = (text: string): { rows: DeckRow[]; skipped: number } => {
  const records = parse(text, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    bom: true,
    relax_column_count: true,
  }) as Record<string, string | undefined>[];
  const rows: DeckRow[] = [];
  records.forEach(({ artist = '', title = '', year = '', spotify = '' }) => {
    const trackId = TRACK_LINK.exec(spotify)?.[1];
    if (!trackId || !YEAR.test(year)) return;
    rows.push({ trackId, title, artist, year: Number(year) });
  });
  return { rows, skipped: records.length - rows.length };
};
