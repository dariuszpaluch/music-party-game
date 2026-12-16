// The edit distance is the textbook Levenshtein; the title and artist handling follows Songline's game-logic.js (MIT).
import {
  artistNames,
  normalizeArtist,
  normalizeTitle,
} from "../text/normalize";

export type Answer = { title: string; artist: string };

export type AnswerCheck = {
  titleOk: boolean;
  artistOk: boolean;
  correct: boolean;
};

/** Words that join titles and names; "&" is already gone after the cleaning. */
const JOINERS = new Set(["and", "i"]);
const TITLE_PARTS = /\s+\/\s+/;
const BRACKET_CHARS = /[()[\]]/g;
const CHARS_PER_TYPO = 4;

/** One typo per 4 characters, none below 4. */
export const allowedTypos = (length: number): number =>
  Math.floor(length / CHARS_PER_TYPO);

const distance = (a: string, b: string): number => {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  [...a].forEach((charA, i) => {
    const next = [i + 1];
    [...b].forEach((charB, j) => {
      next.push(
        Math.min(
          row[j + 1] + 1,
          next[j] + 1,
          row[j] + (charA === charB ? 0 : 1),
        ),
      );
    });
    row = next;
  });
  return row[b.length];
};

const close = (typed: string, target: string): boolean =>
  Boolean(typed) &&
  Boolean(target) &&
  distance(typed, target) <= allowedTypos(target.length);

/** A title without the joining words, so "Love and Peace" = "Love & Peace" = "Love Peace". */
const titleKey = (title: string): string =>
  normalizeTitle(title)
    .split(" ")
    .filter((word) => !JOINERS.has(word))
    .join(" ");

/** Both must match. A card with several artists needs one of them. A title like "A / B" may be typed as the whole or as one half. */
export const checkAnswer = (
  answer: Answer,
  card: { title: string; artist: string },
): AnswerCheck => {
  const typedTitle = titleKey(answer.title);
  // The cleaning cuts a bracket part, but "(I Can't Get No) Satisfaction" also has the bracket text in its name
  const titles = [card.title, card.title.replace(BRACKET_CHARS, " ")];
  const titleOk = titles
    .flatMap((title) => [title, ...title.split(TITLE_PARTS)])
    .some((target) => close(typedTitle, titleKey(target)));
  const typedArtists = [
    ...artistNames(answer.artist),
    normalizeArtist(answer.artist),
  ];
  const cardArtists = [
    ...artistNames(card.artist),
    normalizeArtist(card.artist),
  ];
  const artistOk = typedArtists.some((typed) =>
    cardArtists.some((target) => close(typed, target)),
  );
  return { titleOk, artistOk, correct: titleOk && artistOk };
};
