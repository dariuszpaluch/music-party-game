// Title and artist cleaning for song matching. MusicBrainz year lookup uses it now; the answer check reuses it.

const SPACES = /\s+/g;
const BRACKETS = /\s*[([][^)\]]*[)\]]/g;
const AFTER_DASH = /\s+-\s+.*$/;
const FEATURING = /\s+(?:feat|ft|featuring)\b.*$/i;
const FEATURING_ANYWHERE = /[([]?\s*\b(?:feat|ft|featuring)\b\.?/gi;
const NOT_LETTERS = /[^\p{L}\p{N}\s]/gu;
const SEVERAL_ARTISTS = /\s*(?:,|&|\+|\sx\s|\sand\s|\swith\s|\/\/)\s*/i;

/**
 * Lowercase, no accents and no apostrophes. "ł" has no accent form, so it is mapped by hand.
 * @param text - Any text.
 * @returns the plain text.
 */
export const plain = (text: string): string =>
  text.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '').replace(/['’`]/g, '');

/**
 * Cuts what streaming services add after the real name: brackets, " - 2004 Remaster", "feat. ...".
 * @param text - Title or artist.
 * @returns the text without the extras (the original text when nothing else is left).
 */
const withoutExtras = (text: string): string => {
  const cut = text.replace(BRACKETS, '').replace(AFTER_DASH, '').replace(FEATURING, '').trim();
  return cut || text;
};

/**
 * Cleans a song title for comparison.
 * @param title - Title as the CSV or MusicBrainz gives it.
 * @returns lowercase words without accents, brackets, punctuation and edition suffixes.
 */
export const normalizeTitle = (title: string): string =>
  plain(withoutExtras(title)).replace(NOT_LETTERS, ' ').replace(SPACES, ' ').trim();

/**
 * Cleans an artist name for comparison. A leading "The" is dropped.
 * @param artist - Artist as the CSV or MusicBrainz gives it.
 * @returns lowercase name without accents, punctuation, "feat. ..." and "the".
 */
export const normalizeArtist = (artist: string): string =>
  plain(withoutExtras(artist).replace(/^the\s+/i, ''))
    .replace(NOT_LETTERS, '')
    .replace(SPACES, ' ')
    .trim();

/**
 * The first artist of a list like "A, B", "A & B" or "A feat. B".
 * @param artist - Artist field.
 * @returns the cleaned name of the first one.
 */
export const primaryArtist = (artist: string): string =>
  normalizeArtist(withoutExtras(artist).split(SEVERAL_ARTISTS)[0]);

/**
 * The first artist as plain words ("Jay-Z & Alicia Keys" gives "jay z"), for a search query.
 * @param artist - Artist field.
 * @returns lowercase words without accents and punctuation.
 */
export const primaryArtistWords = (artist: string): string =>
  plain(
    withoutExtras(artist)
      .split(SEVERAL_ARTISTS)[0]
      .replace(/^the\s+/i, ''),
  )
    .replace(NOT_LETTERS, ' ')
    .replace(SPACES, ' ')
    .trim();

/**
 * Whether two artist fields name the same main artist.
 * @param a - Artist field.
 * @param b - Another artist field.
 * @returns true when the first artists are equal.
 */
export const artistMatches = (a: string, b: string): boolean => primaryArtist(a) === primaryArtist(b);

/**
 * Every artist of a field like "A, B", "A & B", "A x B" or "A feat. B", each cleaned. A typed answer and a card use
 * the same list, so one artist in common is enough.
 * @param artist - Artist field.
 * @returns the cleaned names, without empty ones.
 */
export const artistNames = (artist: string): string[] =>
  artist.replace(FEATURING_ANYWHERE, ',').split(SEVERAL_ARTISTS).map(normalizeArtist).filter(Boolean);
