const POLISH_L_STROKE = /ł/g;
const LEADING_THE = /^the\s+/i;
const SPACES = /\s+/g;
const BRACKETS = /\s*[([][^)\]]*[)\]]/g;
const AFTER_DASH = /\s+-\s+.*$/;
const FEATURING = /\s+(?:feat|ft|featuring)\b.*$/i;
const FEATURING_ANYWHERE = /[([]?\s*\b(?:feat|ft|featuring)\b\.?/gi;
const NOT_LETTERS = /[^\p{L}\p{N}\s]/gu;
const SEVERAL_ARTISTS = /\s*(?:,|&|\+|\sx\s|\sand\s|\swith\s|\/\/)\s*/i;

export const plain = (text: string): string =>
  text.toLowerCase().replace(POLISH_L_STROKE, 'l').normalize('NFD').replace(/\p{M}/gu, '').replace(/['’`]/g, '');

const withoutExtras = (text: string): string => {
  const cut = text.replace(BRACKETS, '').replace(AFTER_DASH, '').replace(FEATURING, '').trim();

  return cut || text;
};

export const normalizeTitle = (title: string): string =>
  plain(withoutExtras(title)).replace(NOT_LETTERS, ' ').replace(SPACES, ' ').trim();

export const normalizeArtist = (artist: string): string =>
  plain(withoutExtras(artist).replace(LEADING_THE, '')).replace(NOT_LETTERS, '').replace(SPACES, ' ').trim();

export const primaryArtist = (artist: string): string =>
  normalizeArtist(withoutExtras(artist).split(SEVERAL_ARTISTS)[0]);

export const primaryArtistWords = (artist: string): string =>
  plain(withoutExtras(artist).split(SEVERAL_ARTISTS)[0].replace(LEADING_THE, ''))
    .replace(NOT_LETTERS, ' ')
    .replace(SPACES, ' ')
    .trim();

export const artistMatches = (a: string, b: string): boolean => primaryArtist(a) === primaryArtist(b);

export const artistNames = (artist: string): string[] =>
  artist.replace(FEATURING_ANYWHERE, ',').split(SEVERAL_ARTISTS).map(normalizeArtist).filter(Boolean);
