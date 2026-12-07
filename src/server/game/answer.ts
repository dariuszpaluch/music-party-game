// The loose check of a typed title and artist against the card. Built on the cleaning in `text/normalize.ts`.
// The edit distance is the textbook Levenshtein; the title and artist handling follows Songline's game-logic.js (MIT).
import { artistNames, normalizeArtist, normalizeTitle } from '../text/normalize';

/** What a player typed: both may be empty. */
export type Answer = { title: string; artist: string };

/** Which parts matched. `correct` needs both. */
export type AnswerCheck = { titleOk: boolean; artistOk: boolean; correct: boolean };

/** Words that join titles and names; "&" is already gone after the cleaning. */
const JOINERS = new Set(['and', 'i']);
const TITLE_PARTS = /\s+\/\s+/;
const BRACKET_CHARS = /[()[\]]/g;
const CHARS_PER_TYPO = 4;

/**
 * How many typos a name of this length may have: one per 4 characters, none below 4.
 * @param length - Length of the cleaned name on the card.
 * @returns the largest edit distance that still matches.
 */
export const allowedTypos = (length: number): number => Math.floor(length / CHARS_PER_TYPO);

/**
 * Number of single-character edits between two texts.
 * @param a - Text.
 * @param b - Another text.
 * @returns the Levenshtein distance.
 */
const distance = (a: string, b: string): number => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  [...a].forEach((charA, i) => {
    const next = [i + 1];
    [...b].forEach((charB, j) => {
      next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (charA === charB ? 0 : 1)));
    });
    row = next;
  });
  return row[b.length];
};

/**
 * Whether a typed name is the card's name, give or take a few typos.
 * @param typed - Cleaned typed text.
 * @param target - Cleaned text of the card.
 */
const close = (typed: string, target: string): boolean =>
  Boolean(typed) && Boolean(target) && distance(typed, target) <= allowedTypos(target.length);

/**
 * A title without the joining words, so "Love and Peace" = "Love & Peace" = "Love Peace".
 * @param title - Any title.
 * @returns the comparison key.
 */
const titleKey = (title: string): string =>
  normalizeTitle(title)
    .split(' ')
    .filter((word) => !JOINERS.has(word))
    .join(' ');

/**
 * Checks the typed title and artist against the card. Both must match. A card with several artists needs one of them.
 * A title like "A / B" may be typed as the whole or as one half.
 * @param answer - What the player typed.
 * @param card - The song's title and artist.
 * @returns which parts matched and whether the answer is correct.
 */
export const checkAnswer = (answer: Answer, card: { title: string; artist: string }): AnswerCheck => {
  const typedTitle = titleKey(answer.title);
  // The cleaning cuts a bracket part, but "(I Can't Get No) Satisfaction" also has the bracket text in its name
  const titles = [card.title, card.title.replace(BRACKET_CHARS, ' ')];
  const titleOk = titles
    .flatMap((title) => [title, ...title.split(TITLE_PARTS)])
    .some((target) => close(typedTitle, titleKey(target)));
  const typedArtists = [...artistNames(answer.artist), normalizeArtist(answer.artist)];
  const cardArtists = [...artistNames(card.artist), normalizeArtist(card.artist)];
  const artistOk = typedArtists.some((typed) => cardArtists.some((target) => close(typed, target)));
  return { titleOk, artistOk, correct: titleOk && artistOk };
};
