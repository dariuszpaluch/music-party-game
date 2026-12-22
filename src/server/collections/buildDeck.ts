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

export const isComplete = (card: Song): card is Song & { year: number } =>
  card.title !== '' && card.artist !== '' && card.year !== undefined;

/** The first collection in the list wins for title and artist. */
export const buildDeck = (
  collections: readonly LoadedCollection[],
  picked: readonly CollectionCode[],
  random: () => number = Math.random,
  switchedOff: readonly string[] = [],
): { cards: Song[]; skipped: number } => {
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
          bySpotifyId.set(spotifyId, { spotifyId, title, artist, year, collections: [code] });
        }
      });
    });

  return { cards: shuffle([...bySpotifyId.values()], random), skipped };
};
