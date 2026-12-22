import {
  aiAnswerOf,
  PROPOSED_AI_COLUMN,
  PROPOSED_MUSICBRAINZ_COLUMN,
  proposedYearOf,
  readCsvCells,
  spotifyIdOf,
  STATUS_COLUMN,
  yearStatusOf,
} from './parseCsv';
import type { SongYear } from './songYear';

const YEAR_COLUMN = 'year';

type Cell = { start: number; end: number };
type CsvRecord = { cells: Cell[]; end: number };

const scanRecords = (text: string): CsvRecord[] => {
  const records: CsvRecord[] = [];
  let cells: Cell[] = [];
  let start = 0;
  let isQuoted = false;

  for (let at = 0; at <= text.length; at += 1) {
    const char = text[at];

    if (isQuoted) {
      if (char === '"' && text[at + 1] === '"') {
        at += 1;
      } else if (char === '"') {
        isQuoted = false;
      }

      continue;
    }

    if (char === '"') {
      isQuoted = true;
    } else if (char === ',') {
      cells.push({ start, end: at });
      start = at + 1;
    } else if (char === '\n' || char === '\r' || at === text.length) {
      cells.push({ start, end: at });
      records.push({ cells, end: at });
      cells = [];
      at += char === '\r' && text[at + 1] === '\n' ? 1 : 0;
      start = at + 1;
    }
  }

  return records;
};

const asUtf8 = (latin1Text: string): string => Buffer.from(latin1Text, 'latin1').toString('utf8');

/** Decoded as UTF-8, where `trim` also removes a BOM in front of the quotes. */
const quotedText = (text: string, { start, end }: Cell): string => asUtf8(text.slice(start, end)).trim();

const cellText = (text: string, cell: Cell): string => {
  const raw = quotedText(text, cell);

  return raw.startsWith('"') ? raw.slice(1, -1).replaceAll('""', '"') : raw;
};

type Change = { at: number; remove: number; insert: string };

const rowChanges = (record: CsvRecord, values: ReadonlyMap<number, string>): Change[] => {
  const { cells } = record;
  const replaced = [...values]
    .filter(([column]) => column < cells.length)
    .map(([column, value]) => ({
      at: cells[column].start,
      remove: cells[column].end - cells[column].start,
      insert: value,
    }));
  const lastColumn = Math.max(...values.keys());

  if (lastColumn < cells.length) {
    return replaced;
  }

  const tail = Array.from(
    { length: lastColumn - cells.length + 1 },
    (_, index) => values.get(cells.length + index) ?? '',
  );

  return [
    ...replaced,
    {
      at: record.end,
      remove: 0,
      insert: tail.map((value) => `,${value}`).join(''),
    },
  ];
};

const applyChangesInTextOrder = (text: string, changesInTextOrder: Change[]): string =>
  [...changesInTextOrder]
    .reverse()
    .sort((a, b) => b.at - a.at)
    .reduce((current, { at, remove, insert }) => current.slice(0, at) + insert + current.slice(at + remove), text);

const lineOf = (text: string, at: number): number => text.slice(0, at).split(/\r\n|\r|\n/).length;

/** A new column gives a meaning to the cells after the last column, and the write would replace them. */
const refuseTextAfterLastColumn = (text: string, header: CsvRecord, records: CsvRecord[]): void => {
  const extra = records.flatMap(({ cells }) => cells.slice(header.cells.length)).find((cell) => cellText(text, cell));

  if (extra) {
    throw new Error(`Line ${lineOf(text, extra.start)} has text after the last column, so no column can be added`);
  }
};

const songYearCells = ({ year, yearStatus, proposedMusicBrainz, proposedAi }: SongYear) => [
  { column: YEAR_COLUMN, value: year, isOwnText: () => true },
  { column: STATUS_COLUMN, value: yearStatus, isOwnText: (text: string) => yearStatusOf(text) !== undefined },
  {
    column: PROPOSED_MUSICBRAINZ_COLUMN,
    value: proposedMusicBrainz,
    isOwnText: (text: string) => proposedYearOf(text) !== undefined,
  },
  { column: PROPOSED_AI_COLUMN, value: proposedAi, isOwnText: (text: string) => aiAnswerOf(text) !== undefined },
];

const neededColumns = (songYear: SongYear): string[] =>
  songYearCells(songYear)
    .filter(({ value }) => value !== undefined)
    .map(({ column }) => column);

const newCells = (columns: string[], songYear: SongYear, oldTextOf: (column: string) => string): Map<number, string> =>
  new Map(
    songYearCells(songYear)
      .filter(({ column, value, isOwnText }) => value !== undefined || isOwnText(oldTextOf(column)))
      .map(({ column, value }) => [columns.lastIndexOf(column), String(value ?? '')]),
  );

/**
 * `text` is the file decoded as latin1, so every byte stays as it was. Sets the year, the status and the Proposed years
 * of every row of the song, and adds a missing column at the end of the header. Without a `yearStatus` it adds no status
 * column, empties a status that the game knows and keeps an unknown word. The same holds for the Proposed years. `oldYears`
 * are the different years it replaced, empty when no year changed. Gives null when no row holds the song. Throws when a column is missing and a
 * row of any song has text after the last column.
 */
export const setYearInCsv = (
  text: string,
  spotifyId: string,
  songYear: SongYear,
): { text: string; oldYears: string[] } | null => {
  // The reader skips blank lines, also before the header.
  const [header, ...records] = scanRecords(text).filter(
    ({ cells }) => cells.length > 1 || quotedText(text, cells[0]) !== '',
  );

  if (!header) {
    return null;
  }

  const names = header.cells.map((cell) => cellText(text, cell).trim().toLowerCase());

  // Of two columns with the same name, the reader takes the last one that the row has.
  const valueOf = ({ cells }: CsvRecord, name: string): string => {
    const cell = cells.filter((_, column) => names[column] === name).at(-1);

    return cell ? cellText(text, cell) : '';
  };

  const rows = records.filter((record) => spotifyIdOf(valueOf(record, 'spotify')) === spotifyId);

  if (!rows.length) {
    return null;
  }

  const added = neededColumns(songYear).filter((name) => !names.includes(name));

  if (added.length) {
    refuseTextAfterLastColumn(text, header, records);
  }

  const columns = [...names, ...added];
  const headerChanges: Change[] = added.length
    ? [
        {
          at: header.end,
          remove: 0,
          insert: added.map((name) => `,${name}`).join(''),
        },
      ]
    : [];

  const changes = rows.flatMap((row) =>
    rowChanges(
      row,
      newCells(columns, songYear, (column) => valueOf(row, column)),
    ),
  );
  const years = rows.map((row) => valueOf(row, YEAR_COLUMN));

  return {
    text: applyChangesInTextOrder(text, [...headerChanges, ...changes]),
    oldYears: [...new Set(years)].filter((oldYear) => oldYear !== String(songYear.year)),
  };
};

const hasSameCells = (row: string[], other: string[]): boolean =>
  Array.from({ length: Math.max(row.length, other.length) }).every(
    (_, column) => (row[column] ?? '') === (other[column] ?? ''),
  );

type SongWrite = { spotifyId: string; songYear: SongYear };

/** There is no backup of the files, so the reader checks the new text before it replaces the old one. */
const isOnlyYearChanged = (before: string, after: string, { spotifyId, songYear }: SongWrite): boolean => {
  const old = readCsvCells(before);
  const { names, rows } = readCsvCells(after);

  const lastCellOf = (row: string[], name: string): string =>
    row.filter((_, column) => names[column] === name).at(-1) ?? '';

  const expectedRow = (row: string[]): string[] => {
    if (spotifyIdOf(lastCellOf(row, 'spotify')) !== spotifyId) {
      return row;
    }

    const written = newCells(names, songYear, (column) => lastCellOf(row, column));

    return Array.from(
      { length: Math.max(names.length, row.length) },
      (_, column) => written.get(column) ?? row[column] ?? '',
    );
  };

  return (
    neededColumns(songYear).every((column) => names.includes(column)) &&
    hasSameCells(names.slice(0, old.names.length), old.names) &&
    rows.length === old.rows.length &&
    rows.every((row, index) => hasSameCells(row, expectedRow(old.rows[index])))
  );
};

/** `text` is as in `setYearInCsv`. Throws an error that names the file when it refuses the write. */
export const setYearInFile = (file: { name: string; text: string }, spotifyId: string, songYear: SongYear) => {
  const { name, text } = file;

  try {
    const next = setYearInCsv(text, spotifyId, songYear);

    if (!next) {
      throw new Error('The game reads the song from this file, but the writer does not find its row');
    }

    if (!isOnlyYearChanged(asUtf8(text), asUtf8(next.text), { spotifyId, songYear })) {
      throw new Error('The write would change more than the year, the status and the Proposed years of the song');
    }

    return next;
  } catch (error) {
    throw new Error(`${name} is not written: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  }
};
