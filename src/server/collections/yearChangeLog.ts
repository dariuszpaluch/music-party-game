import { appendFile } from 'fs/promises';
import path from 'path';

export const YEAR_CHANGE_LOG = 'year-changes.log';

/** One file where the year of a song changed. `oldYear` is the text of the CSV: empty when the file had no year. */
export type YearChange = {
  author: 'host' | 'year-check';
  file: string;
  oldYear: string;
  newYear: number;
  spotifyId: string;
  artist: string;
  title: string;
};

const FORMULA_START = /^[=+\-@]/;

const logField = (text: string): string =>
  text
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim()
    .replace(FORMULA_START, "'$&");

/**
 * Adds one line for each change to the log in the Collections folder. A field has no control characters, and a `'` before
 * a text that a spreadsheet reads as a formula. Throws the file system error of a failed write.
 */
export const appendYearChanges = async (dir: string, changes: readonly YearChange[], at: Date): Promise<void> => {
  if (!changes.length) {
    return;
  }

  const lines = changes.map(
    ({ author, file, oldYear, newYear, spotifyId, artist, title }) =>
      `${[at.toISOString(), author, file, oldYear, String(newYear), spotifyId, artist, title].map(logField).join('\t')}\n`,
  );
  await appendFile(path.join(dir, YEAR_CHANGE_LOG), lines.join(''), { flush: true });
};
