import { PRINTED_EDITIONS, type DeckCard, type EditionCode } from '../../shared/decks';
import type { YearsMap } from '../../shared/years';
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
 * The first edition in the list wins for title and artist; `editions` of a card lists all that hold it.
 * The year is, in this order: the host's fix, the year printed in an edition that has it, the MusicBrainz year that
 * is marked ok, the CSV year (an unsure track keeps it until it is fixed).
 * The game start calls this with a fresh shuffle for each new game.
 * @param editions - All loaded editions, in list order.
 * @param picked - Codes the host picked.
 * @param random - Random function for the shuffle (`Math.random` in the app).
 * @param years - Year entries of the MusicBrainz check.
 * @param disabled - Track ids the host switched off for good; they are left out of every deck.
 * @returns the cards, and the number of CSV rows left out in the picked editions.
 */
export const buildDeck = (
  editions: readonly LoadedEdition[],
  picked: readonly EditionCode[],
  random: () => number = Math.random,
  years: YearsMap = {},
  disabled: readonly string[] = [],
): { cards: DeckCard[]; skipped: number } => {
  const printed = new Map<string, number>();
  editions
    .filter(({ code }) => (PRINTED_EDITIONS as readonly string[]).includes(code))
    .forEach(({ rows }) => rows.forEach(({ trackId, year }) => printed.has(trackId) || printed.set(trackId, year)));
  /** The year a card shows. */
  const yearOf = (trackId: string, csvYear: number): number => {
    const entry = years[trackId];
    if (entry?.status === 'fixed') return entry.year;
    return printed.get(trackId) ?? (entry?.status === 'ok' ? entry.year : csvYear);
  };
  const byTrack = new Map<string, DeckCard>();
  let skipped = 0;
  editions
    .filter(({ code }) => picked.includes(code))
    .forEach(({ code, rows, skipped: left }) => {
      skipped += left;
      rows.forEach(({ trackId, year, ...song }) => {
        if (disabled.includes(trackId)) return;
        const card = byTrack.get(trackId);
        if (card) card.editions.push(code);
        else byTrack.set(trackId, { trackId, ...song, year: yearOf(trackId, year), editions: [code] });
      });
    });
  return { cards: shuffle([...byTrack.values()], random), skipped };
};
