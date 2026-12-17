const SPACES = /\s+/g;
const BRACKETS = /\s*[([][^)\]]*[)\]]/g;
const AFTER_DASH = /\s+-\s+.*$/;
const FEATURING = /\s+(?:feat|ft|featuring)\b.*$/i;
const FEATURING_ANYWHERE = /[([]?\s*\b(?:feat|ft|featuring)\b\.?/gi;
const NOT_LETTERS = /[^\p{L}\p{N}\s]/gu;
const SEVERAL_ARTISTS = /\s*(?:,|&|\+|\sx\s|\sand\s|\swith\s|\/\/)\s*/i;

/** "ł" has no accent form, so it is mapped by hand. */
export const plain = (text: string): string =>
  text.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/\p{M}/gu, '').replace(/['’`]/g, '');

/** Cuts brackets, " - 2004 Remaster" and "feat. ...". Keeps the original text when nothing else is left. */
const withoutExtras = (text: string): string => {
  const cut = text.replace(BRACKETS, '').replace(AFTER_DASH, '').replace(FEATURING, '').trim();

  return cut || text;
};

export const normalizeTitle = (title: string): string =>
  plain(withoutExtras(title)).replace(NOT_LETTERS, ' ').replace(SPACES, ' ').trim();

/** A leading "The" is dropped. */
export const normalizeArtist = (artist: string): string =>
  plain(withoutExtras(artist).replace(/^the\s+/i, ''))
    .replace(NOT_LETTERS, '')
    .replace(SPACES, ' ')
    .trim();

export const primaryArtist = (artist: string): string =>
  normalizeArtist(withoutExtras(artist).split(SEVERAL_ARTISTS)[0]);

/** "Jay-Z & Alicia Keys" gives "jay z", for a search query. */
export const primaryArtistWords = (artist: string): string =>
  plain(
    withoutExtras(artist)
      .split(SEVERAL_ARTISTS)[0]
      .replace(/^the\s+/i, ''),
  )
    .replace(NOT_LETTERS, ' ')
    .replace(SPACES, ' ')
    .trim();

export const artistMatches = (a: string, b: string): boolean => primaryArtist(a) === primaryArtist(b);

/** A typed answer and a card use the same list, so one artist in common is enough. */
export const artistNames = (artist: string): string[] =>
  artist.replace(FEATURING_ANYWHERE, ',').split(SEVERAL_ARTISTS).map(normalizeArtist).filter(Boolean);
