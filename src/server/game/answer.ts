// The edit distance is the textbook Levenshtein; the title and artist handling follows Songline's game-logic.js (MIT).
import { artistNames, normalizeArtist, normalizeTitle } from '../text/normalize';

export type Answer = { title: string; artist: string };

export type AnswerCheck = { titleOk: boolean; artistOk: boolean; correct: boolean };

const JOINERS = new Set(['and', 'i']);
const TITLE_PARTS = /\s+\/\s+/;
const BRACKET_CHARS = /[()[\]]/g;
const CHARS_PER_TYPO = 4;

export const allowedTypos = (length: number): number => Math.floor(length / CHARS_PER_TYPO);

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

const close = (typed: string, target: string): boolean =>
  Boolean(typed) && Boolean(target) && distance(typed, target) <= allowedTypos(target.length);

const titleKey = (title: string): string =>
  normalizeTitle(title)
    .split(' ')
    .filter((word) => !JOINERS.has(word))
    .join(' ');

export const checkAnswer = (answer: Answer, card: { title: string; artist: string }): AnswerCheck => {
  const typedTitle = titleKey(answer.title);
  const titles = [card.title, card.title.replace(BRACKET_CHARS, ' ')];
  const titleOk = titles
    .flatMap((title) => [title, ...title.split(TITLE_PARTS)])
    .some((target) => close(typedTitle, titleKey(target)));
  const typedArtists = [...artistNames(answer.artist), normalizeArtist(answer.artist)];
  const cardArtists = [...artistNames(card.artist), normalizeArtist(card.artist)];
  const artistOk = typedArtists.some((typed) => cardArtists.some((target) => close(typed, target)));

  return { titleOk, artistOk, correct: titleOk && artistOk };
};
