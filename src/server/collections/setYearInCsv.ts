import {
  aiAnswerOf,
  musicBrainzAnswerOf,
  PROPOSED_AI_COLUMN,
  PROPOSED_MUSICBRAINZ_COLUMN,
  readCsvCells,
  rowSourcesOf,
  STATUS_COLUMN,
  YEAR_COLUMN,
  yearStatusOf,
} from './parseCsv';
import { songIdOf } from './songId';
import type { SongYear } from './songYear';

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

const quotedTextWithoutBom = (text: string, { start, end }: Cell): string => asUtf8(text.slice(start, end)).trim();

const cellText = (text: string, cell: Cell): string => {
  const raw = quotedTextWithoutBom(text, cell);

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

const applyChanges = (text: string, changes: Change[]): string => {
  const inTextOrder = [...changes].sort((a, b) => a.at - b.at);
  const parts: string[] = [];
  let copiedTo = 0;

  for (const { at, remove, insert } of inTextOrder) {
    parts.push(text.slice(copiedTo, at), insert);
    copiedTo = at + remove;
  }

  return parts.join('') + text.slice(copiedTo);
};

const lineOf = (text: string, at: number): number => text.slice(0, at).split(/\r\n|\r|\n/).length;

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
    isOwnText: (text: string) => musicBrainzAnswerOf(text) !== undefined,
  },
  { column: PROPOSED_AI_COLUMN, value: proposedAi, isOwnText: (text: string) => aiAnswerOf(text) !== undefined },
];

type SongYears = ReadonlyMap<string, SongYear>;

const neededColumns = (songYears: SongYears): string[] => {
  const needed = new Set(
    [...songYears.values()].flatMap((songYear) =>
      songYearCells(songYear)
        .filter(({ value }) => value !== undefined)
        .map(({ column }) => column),
    ),
  );

  return [YEAR_COLUMN, STATUS_COLUMN, PROPOSED_MUSICBRAINZ_COLUMN, PROPOSED_AI_COLUMN].filter((column) =>
    needed.has(column),
  );
};

const newCells = (columns: string[], songYear: SongYear, oldTextOf: (column: string) => string): Map<number, string> =>
  new Map(
    songYearCells(songYear)
      .filter(({ column, value, isOwnText }) => value !== undefined || isOwnText(oldTextOf(column)))
      .map(({ column, value }) => [columns.lastIndexOf(column), String(value ?? '')]),
  );

/**
 * `text` is the file decoded as latin1, so every byte stays as it was. Sets the year, the status and the Proposed years
 * of every row of the songs in `songYears` (by Song id), and adds a missing column at the end of the header. For a
 * song without a `yearStatus` it adds no status column, empties a status that the game knows and keeps an unknown word.
 * The same holds for the Proposed years. `oldYears` has each song it found, with the different years it replaced: empty
 * when no year changed. Throws when a column is missing and a row of any song has text after the last column.
 */
export const setYearsInCsv = (
  text: string,
  songYears: SongYears,
): { text: string; oldYears: Map<string, string[]> } => {
  const isBlankLine = ({ cells }: CsvRecord): boolean =>
    cells.length === 1 && quotedTextWithoutBom(text, cells[0]) === '';
  const [header, ...records] = scanRecords(text).filter((record) => !isBlankLine(record));

  if (!header) {
    return { text, oldYears: new Map() };
  }

  const names = header.cells.map((cell) => cellText(text, cell).trim().toLowerCase());

  const lastValueOf = ({ cells }: CsvRecord, name: string): string => {
    const cell = cells.filter((_, column) => names[column] === name).at(-1);

    return cell ? cellText(text, cell) : '';
  };

  const rows = records.flatMap((record) => {
    const songId = songIdOf(rowSourcesOf((column) => lastValueOf(record, column)));
    const songYear = songId === undefined ? undefined : songYears.get(songId);

    return songId !== undefined && songYear ? [{ record, songId, songYear }] : [];
  });

  if (!rows.length) {
    return { text, oldYears: new Map() };
  }

  const added = neededColumns(songYears).filter((name) => !names.includes(name));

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

  const changes = rows.flatMap(({ record, songYear }) =>
    rowChanges(
      record,
      newCells(columns, songYear, (column) => lastValueOf(record, column)),
    ),
  );
  const oldYears = new Map<string, string[]>();

  for (const { record, songId, songYear } of rows) {
    const found = oldYears.get(songId) ?? [];
    const oldYear = lastValueOf(record, YEAR_COLUMN);
    const isNew = oldYear !== String(songYear.year) && !found.includes(oldYear);
    oldYears.set(songId, isNew ? [...found, oldYear] : found);
  }

  return { text: applyChanges(text, [...headerChanges, ...changes]), oldYears };
};

const hasSameCells = (row: string[], other: string[]): boolean =>
  Array.from({ length: Math.max(row.length, other.length) }).every(
    (_, column) => (row[column] ?? '') === (other[column] ?? ''),
  );

const areOnlyYearsChanged = (before: string, after: string, songYears: SongYears): boolean => {
  const old = readCsvCells(before);
  const { names, rows } = readCsvCells(after);

  const lastCellOf = (row: string[], name: string): string =>
    row.filter((_, column) => names[column] === name).at(-1) ?? '';

  const expectedRow = (row: string[]): string[] => {
    const songYear = songYears.get(songIdOf(rowSourcesOf((column) => lastCellOf(row, column))) ?? '');

    if (!songYear) {
      return row;
    }

    const written = newCells(names, songYear, (column) => lastCellOf(row, column));

    return Array.from(
      { length: Math.max(names.length, row.length) },
      (_, column) => written.get(column) ?? row[column] ?? '',
    );
  };

  return (
    neededColumns(songYears).every((column) => names.includes(column)) &&
    hasSameCells(names.slice(0, old.names.length), old.names) &&
    rows.length === old.rows.length &&
    rows.every((row, index) => hasSameCells(row, expectedRow(old.rows[index])))
  );
};

/**
 * `text` is as in `setYearsInCsv`. Throws an error that names the file when it refuses the write, also when a song of
 * `songYears` has no row in it.
 */
export const setYearsInFile = ({ name, text }: { name: string; text: string }, songYears: SongYears) => {
  try {
    const next = setYearsInCsv(text, songYears);
    const hasEverySong = [...songYears.keys()].every((songId) => next.oldYears.has(songId));

    if (!hasEverySong) {
      throw new Error('The game reads the song from this file, but the writer does not find its row');
    }

    if (!areOnlyYearsChanged(asUtf8(text), asUtf8(next.text), songYears)) {
      throw new Error('The write would change more than the year, the status and the Proposed years of the song');
    }

    return next;
  } catch (error) {
    throw new Error(`${name} is not written: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  }
};
