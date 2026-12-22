import { parse } from 'csv-parse/sync';

import type { AiAnswer } from '../../shared/years';
import { SONG_YEAR_STATUSES, withStrongerYear, type SongYear, type SongYearStatus } from './songYear';

/** An empty `title` or `artist`, or no `year`: the file does not have it. The other fields are as in `SongYear`. */
export type CollectionFileRow = Omit<SongYear, 'year'> & {
  spotifyId: string;
  title: string;
  artist: string;
  year: number | undefined;
};

export const STATUS_COLUMN = 'status';
export const PROPOSED_MUSICBRAINZ_COLUMN = 'proposed_musicbrainz';
export const PROPOSED_AI_COLUMN = 'proposed_ai';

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

/** Undefined for an empty or unknown word: the year is not checked. */
export const yearStatusOf = (text: string): SongYearStatus | undefined =>
  SONG_YEAR_STATUSES.find((status) => status === text);

/** Undefined for an empty cell or a text that is not four digits: there is no Proposed year. */
export const proposedYearOf = (text: string): number | undefined => (YEAR.test(text) ? Number(text) : undefined);

/** Undefined for an empty cell or a text that is not an answer: AI was not asked. */
export const aiAnswerOf = (text: string): AiAnswer | undefined => (text === 'unknown' ? text : proposedYearOf(text));

/**
 * Every row of the file, with the repeats of a song. Only the Spotify song link is required. A row without it, or with a
 * year that is not four digits, is left out and counted in `skipped`. `skippedConfirmed` has the Spotify id of each
 * left out row with the status `confirmed`. Throws when the CSV is malformed.
 */
export const parseCollectionRows = (
  text: string,
): { rows: CollectionFileRow[]; skipped: number; skippedConfirmed: string[] } => {
  const records = parse(text, {
    ...READER_OPTIONS,
    columns: columnNames,
  }) as Record<string, string | undefined>[];
  const skippedConfirmed: string[] = [];
  const rows = records.flatMap((record) => {
    const { artist = '', title = '', year = '', spotify = '' } = record;
    const spotifyId = spotifyIdOf(spotify);
    const yearStatus = yearStatusOf(record[STATUS_COLUMN] ?? '');
    const proposedMusicBrainz = proposedYearOf(record[PROPOSED_MUSICBRAINZ_COLUMN] ?? '');
    const proposedAi = aiAnswerOf(record[PROPOSED_AI_COLUMN] ?? '');

    if (spotifyId && (year === '' || YEAR.test(year))) {
      return [
        {
          spotifyId,
          title,
          artist,
          year: year === '' ? undefined : Number(year),
          yearStatus,
          proposedMusicBrainz,
          proposedAi,
        },
      ];
    }

    if (spotifyId && yearStatus === 'confirmed') {
      skippedConfirmed.push(spotifyId);
    }

    return [];
  });

  return { rows, skipped: records.length - rows.length, skippedConfirmed };
};

/** One row for each song: the first one, with the strongest year of its repeats. */
export const mergeRepeats = (rows: readonly CollectionFileRow[]): CollectionFileRow[] => {
  const bySpotifyId = new Map<string, CollectionFileRow>();
  rows.forEach((row) => {
    const first = bySpotifyId.get(row.spotifyId);
    bySpotifyId.set(row.spotifyId, first ? withStrongerYear(first, row) : row);
  });

  return [...bySpotifyId.values()];
};

/** `parseCollectionRows` with one row for each song. Throws when the CSV is malformed. */
export const parseCollectionCsv = (text: string): { rows: CollectionFileRow[]; skipped: number } => {
  const { rows, skipped } = parseCollectionRows(text);

  return { rows: mergeRepeats(rows), skipped };
};
