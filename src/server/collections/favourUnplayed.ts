import type { Song } from '../../shared/collections';
import type { ChanceOf } from '../songs/playHistory';

const byChance = (shuffled: readonly Song[], chanceOf: ChanceOf): Song[] =>
  shuffled
    .map((song, index) => ({
      song,
      wait: -Math.log(1 - (index + 0.5) / shuffled.length) / chanceOf(song.spotifyId),
    }))
    .sort((first, second) => first.wait - second.wait)
    .map(({ song }) => song);

/**
 * Moves the Songs with a low chance back in a shuffled Deck. A Song changes places only with Songs of its first
 * Collection, so a new Collection does not push out the Songs of a played one. Equal chances keep the order.
 */
export const favourUnplayed = (shuffled: readonly Song[], chanceOf: ChanceOf): Song[] => {
  const deck = [...shuffled];

  new Set(shuffled.map(({ collections: [code] }) => code)).forEach((code) => {
    const places = [...shuffled.keys()].filter((place) => shuffled[place].collections[0] === code);
    const songs = byChance(
      places.map((place) => shuffled[place]),
      chanceOf,
    );
    places.forEach((place, index) => {
      deck[place] = songs[index];
    });
  });

  return deck;
};
