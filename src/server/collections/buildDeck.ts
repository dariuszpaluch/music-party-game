import type { Song, CollectionCode } from '../../shared/collections';
import { shuffle } from '../../shared/shuffle';
import type { LoadedCollection } from './loadCollections';
import { findGameYear } from './songYear';

export const isComplete = (card: Song): card is Song & { year: number } =>
  card.title !== '' && card.artist !== '' && card.year !== undefined;

/**
 * The first collection in the list wins for title and artist. `isSpotifyNeeded`: a card has no Song file. False with no
 * cards.
 */
export const buildDeck = (
  collections: readonly LoadedCollection[],
  picked: readonly CollectionCode[],
  random: () => number = Math.random,
  switchedOff: readonly string[] = [],
): { cards: Song[]; skipped: number; isSpotifyNeeded: boolean } => {
  const bySongId = new Map<string, Song>();
  let skipped = 0;
  collections
    .filter(({ code }) => picked.includes(code))
    .forEach(({ code, rows, skipped: left }) => {
      skipped += left;
      rows.forEach((row) => {
        const { songId, sources, title, artist } = row;

        if (switchedOff.includes(songId)) {
          return;
        }

        const card = bySongId.get(songId);

        if (card) {
          card.collections.push(code);
        } else {
          bySongId.set(songId, { songId, sources, title, artist, year: findGameYear(row), collections: [code] });
        }
      });
    });

  const songs = [...bySongId.values()];

  return {
    cards: shuffle(songs, random),
    skipped,
    isSpotifyNeeded: songs.some(({ sources }) => sources.file === undefined),
  };
};
