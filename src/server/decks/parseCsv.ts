import { parse } from 'csv-parse/sync';

export type DeckRow = { trackId: string; title: string; artist: string; year: number };

const TRACK_LINK = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]+)(?:[?#].*)?$/;
const YEAR = /^\d{4}$/;

/**
 * A row without a Spotify track link, a four-digit year, a title or an artist is left out and counted.
 * A track repeated in the file counts once (the first row wins). Throws when the CSV is malformed.
 */
export const parseEditionCsv = (text: string): { rows: DeckRow[]; skipped: number; printed: boolean } => {
  const records = parse(text, {
    columns: true,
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
    if (!trackId || !YEAR.test(year) || !title || !artist) return;
    if (seen.has(trackId)) {
      repeated += 1;
      return;
    }
    seen.add(trackId);
    rows.push({ trackId, title, artist, year: Number(year) });
  });
  return {
    rows,
    skipped: records.length - rows.length - repeated,
    printed: records.length > 0 && records.every(({ year_source }) => year_source === 'card'),
  };
};
