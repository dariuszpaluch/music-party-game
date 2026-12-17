import type { DeckCard, EditionCode } from '../../shared/decks';
import type { SongSource } from '../../shared/songs';
import type { YearsMap } from '../../shared/years';
import type { LoadedEdition } from './loadEditions';

export const shuffle = <T>(items: readonly T[], random: () => number): T[] => {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
};

/** The first printed edition that holds the track wins. */
export const printedYears = (editions: readonly LoadedEdition[]): Map<string, number> => {
  const printed = new Map<string, number>();
  editions
    .filter(({ printed }) => printed)
    .forEach(({ rows }) =>
      rows.forEach(({ trackId, year }) => year === undefined || printed.has(trackId) || printed.set(trackId, year)),
    );

  return printed;
};

export const resolveYear = (
  printed: ReadonlyMap<string, number>,
  years: YearsMap,
  trackId: string,
  csvYear: number | undefined,
): { year: number | undefined; source: SongSource; unsure: boolean } => {
  const entry = years[trackId];
  const printedYear = printed.get(trackId);

  if (entry?.status === 'fixed') {
    return { year: entry.year, source: 'manual', unsure: false };
  }

  if (printedYear !== undefined) {
    return { year: printedYear, source: 'card', unsure: false };
  }

  if (entry?.status === 'ok') {
    return { year: entry.year, source: 'musicbrainz', unsure: false };
  }

  return { year: csvYear, source: 'spotify', unsure: entry?.status === 'unsure' };
};

/** The card has everything a game needs, so it makes no Spotify call for data. */
export const isComplete = (card: DeckCard): card is DeckCard & { year: number } =>
  card.title !== '' && card.artist !== '' && card.year !== undefined;

/**
 * The first edition in the list wins for title and artist. The year, in this order: the host's fix, the year printed in
 * an edition that has it, the MusicBrainz year marked ok, the CSV year (an unsure track keeps it until it is fixed).
 */
export const buildDeck = (
  editions: readonly LoadedEdition[],
  picked: readonly EditionCode[],
  random: () => number = Math.random,
  years: YearsMap = {},
  disabled: readonly string[] = [],
): { cards: DeckCard[]; skipped: number } => {
  const printed = printedYears(editions);
  const yearOf = (trackId: string, csvYear: number | undefined) => resolveYear(printed, years, trackId, csvYear).year;
  const byTrack = new Map<string, DeckCard>();
  let skipped = 0;
  editions
    .filter(({ code }) => picked.includes(code))
    .forEach(({ code, rows, skipped: left }) => {
      skipped += left;
      rows.forEach(({ trackId, year, ...song }) => {
        if (disabled.includes(trackId)) {
          return;
        }

        const card = byTrack.get(trackId);

        if (card) {
          card.editions.push(code);
        } else {
          byTrack.set(trackId, { trackId, ...song, year: yearOf(trackId, year), editions: [code] });
        }
      });
    });

  return { cards: shuffle([...byTrack.values()], random), skipped };
};
