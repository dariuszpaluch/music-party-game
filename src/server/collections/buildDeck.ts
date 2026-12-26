import type { Song, CollectionCode } from '../../shared/collections';
import { shuffle } from '../../shared/shuffle';
import type { LoadedCollection } from './loadCollections';
import { findGameYear } from './songYear';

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
      rows.forEach((row) => {
        const { spotifyId, title, artist } = row;

        if (switchedOff.includes(spotifyId)) {
          return;
        }

        const card = bySpotifyId.get(spotifyId);

        if (card) {
          card.collections.push(code);
        } else {
          bySpotifyId.set(spotifyId, { spotifyId, title, artist, year: findGameYear(row), collections: [code] });
        }
      });
    });

  return { cards: shuffle([...bySpotifyId.values()], random), skipped };
};
