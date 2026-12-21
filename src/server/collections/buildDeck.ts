import type { Song, CollectionCode } from '../../shared/collections';
import type { LoadedCollection } from './loadCollections';

export const shuffle = <T>(items: readonly T[], random: () => number): T[] => {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
};

export const printedYears = (collections: readonly LoadedCollection[]): Map<string, number> => {
  const printed = new Map<string, number>();
  collections
    .filter(({ printed }) => printed)
    .forEach(({ rows }) =>
      rows.forEach(
        ({ spotifyId, year }) => year === undefined || printed.has(spotifyId) || printed.set(spotifyId, year),
      ),
    );

  return printed;
};

export const isComplete = (card: Song): card is Song & { year: number } =>
  card.title !== '' && card.artist !== '' && card.year !== undefined;

/** The first collection in the list wins for title and artist. A Printed year wins over the year of another file. */
export const buildDeck = (
  collections: readonly LoadedCollection[],
  picked: readonly CollectionCode[],
  random: () => number = Math.random,
  switchedOff: readonly string[] = [],
): { cards: Song[]; skipped: number } => {
  const printed = printedYears(collections);
  const bySpotifyId = new Map<string, Song>();
  let skipped = 0;
  collections
    .filter(({ code }) => picked.includes(code))
    .forEach(({ code, rows, skipped: left }) => {
      skipped += left;
      rows.forEach(({ spotifyId, title, artist, year }) => {
        if (switchedOff.includes(spotifyId)) {
          return;
        }

        const card = bySpotifyId.get(spotifyId);

        if (card) {
          card.collections.push(code);
        } else {
          bySpotifyId.set(spotifyId, {
            spotifyId,
            title,
            artist,
            year: printed.get(spotifyId) ?? year,
            collections: [code],
          });
        }
      });
    });

  return { cards: shuffle([...bySpotifyId.values()], random), skipped };
};
