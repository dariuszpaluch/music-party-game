import { parse } from 'csv-parse/sync';

import type { SongSources } from '../../shared/collections';
import type { AiAnswer, ProposedMusicBrainz } from '../../shared/years';
import { songFilePathOf, songIdOf } from './songId';
import { SONG_YEAR_STATUSES, type CollectionFileRow, type SongYearStatus } from './songYear';

const ARTIST_COLUMN = 'artist';
const TITLE_COLUMN = 'title';
export const YEAR_COLUMN = 'year';
const SPOTIFY_COLUMN = 'spotify';
const FILE_COLUMN = 'file';
export const STATUS_COLUMN = 'status';
export const PROPOSED_MUSICBRAINZ_COLUMN = 'proposed_musicbrainz';
export const PROPOSED_AI_COLUMN = 'proposed_ai';

const TRACK_LINK = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]+)(?:[?#].*)?$/;
const YEAR = /^\d{4}$/;

const spotifyIdOf = (link: string): string | undefined => TRACK_LINK.exec(link)?.[1];

/** `cellOf` gives the text of a column, empty when the row does not have it. */
export const rowSourcesOf = (cellOf: (column: string) => string): SongSources => {
  const file = songFilePathOf(cellOf(FILE_COLUMN));
  const spotifyId = spotifyIdOf(cellOf(SPOTIFY_COLUMN));

  return { ...(file !== '' && { file }), ...(spotifyId !== undefined && { spotifyId }) };
};

/** `hasSongFiles`: the app has a folder with Song files, so it reads the `file` column. Default: false. */
export type SongFilesOption = { hasSongFiles?: boolean };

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

const proposedYearOf = (text: string): number | undefined => (YEAR.test(text) ? Number(text) : undefined);

/** Undefined for an empty cell or a text that is not an answer: MusicBrainz has no other year, or no match. */
export const musicBrainzAnswerOf = (text: string): ProposedMusicBrainz | undefined =>
  text === 'pending' ? text : proposedYearOf(text);

/** Undefined for an empty cell or a text that is not an answer: AI was not asked. */
export const aiAnswerOf = (text: string): AiAnswer | undefined => (text === 'unknown' ? text : proposedYearOf(text));

/**
 * Every row of the file, with the repeats of a song. A row needs one source: the Spotify song link or, with
 * `hasSongFiles`, the path of a Song file. A row without a source, or with a year that is not four digits, is left out
 * and counted in `skipped`. `skippedConfirmed` has the Song id of each left out row with the status `confirmed`. Without
 * `hasSongFiles` the `file` column is ignored. Throws when the CSV is malformed.
 */
export const parseCollectionRows = (
  text: string,
  { hasSongFiles = false }: SongFilesOption = {},
): { rows: CollectionFileRow[]; skipped: number; skippedConfirmed: string[] } => {
  const records = parse(text, {
    ...READER_OPTIONS,
    columns: columnNames,
  }) as Record<string, string | undefined>[];
  const skippedConfirmed: string[] = [];
  const rows = records.flatMap((record) => {
    const cellOf = (column: string): string => record[column] ?? '';
    const year = cellOf(YEAR_COLUMN);
    const { file, ...withoutFile } = rowSourcesOf(cellOf);
    const sources = hasSongFiles && file !== undefined ? { ...withoutFile, file } : withoutFile;
    const songId = songIdOf(sources);
    const yearStatus = yearStatusOf(cellOf(STATUS_COLUMN));
    const proposedMusicBrainz = musicBrainzAnswerOf(cellOf(PROPOSED_MUSICBRAINZ_COLUMN));
    const proposedAi = aiAnswerOf(cellOf(PROPOSED_AI_COLUMN));

    if (songId && (year === '' || YEAR.test(year))) {
      return [
        {
          songId,
          sources,
          title: cellOf(TITLE_COLUMN),
          artist: cellOf(ARTIST_COLUMN),
          year: year === '' ? undefined : Number(year),
          yearStatus,
          proposedMusicBrainz,
          proposedAi,
        },
      ];
    }

    if (songId && yearStatus === 'confirmed') {
      skippedConfirmed.push(songId);
    }

    return [];
  });

  return { rows, skipped: records.length - rows.length, skippedConfirmed };
};
