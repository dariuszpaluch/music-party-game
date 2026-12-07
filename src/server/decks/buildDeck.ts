import type { DeckCard, EditionCode } from '../../shared/decks';
import type { LoadedEdition } from './loadEditions';

/**
 * Fisher-Yates shuffle.
 * @param items - Items; not changed.
 * @param random - Returns a number in [0, 1); injected so tests are repeatable.
 * @returns a new array in random order.
 */
export const shuffle = <T>(items: readonly T[], random: () => number): T[] => {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

/**
 * Builds the deck of a game: the picked editions merged, each Spotify track once, shuffled.
 * The first edition in the list wins for title, artist and year; `editions` of a card lists all that hold it.
 * The game start calls this with a fresh shuffle for each new game.
 * @param editions - All loaded editions, in list order.
 * @param picked - Codes the host picked.
 * @param random - Random function for the shuffle (`Math.random` in the app).
 * @returns the cards, and the number of CSV rows left out in the picked editions.
 */
export const buildDeck = (
  editions: readonly LoadedEdition[],
  picked: readonly EditionCode[],
  random: () => number = Math.random,
): { cards: DeckCard[]; skipped: number } => {
  const byTrack = new Map<string, DeckCard>();
  let skipped = 0;
  editions
    .filter(({ code }) => picked.includes(code))
    .forEach(({ code, rows, skipped: left }) => {
      skipped += left;
      rows.forEach(({ trackId, ...song }) => {
        const card = byTrack.get(trackId);
        if (card) card.editions.push(code);
        else byTrack.set(trackId, { trackId, ...song, editions: [code] });
      });
    });
  return { cards: shuffle([...byTrack.values()], random), skipped };
};
