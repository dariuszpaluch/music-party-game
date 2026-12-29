import type { Song } from '../../shared/collections';
import { shuffle } from '../../shared/shuffle';
import { favourUnplayed } from './favourUnplayed';

const songs = (code: string, count: number): Song[] =>
  Array.from({ length: count }, (_, index) => ({
    songId: `${code}-${index}`,
    sources: { spotifyId: `${code}-${index}` },
    title: '',
    artist: '',
    year: undefined,
    collections: [code],
  }));

const seededRandom = (): (() => number) => {
  let seed = 1;

  return () => {
    seed = (seed * 48_271) % 2_147_483_647;

    return seed / 2_147_483_647;
  };
};

const codesOf = (deck: Song[]): string[] => deck.map(({ collections: [code] }) => code);

describe('favourUnplayed', () => {
  it('keeps the shuffled order when all chances are equal', () => {
    const deck = shuffle([...songs('old', 20), ...songs('new', 10)], seededRandom());

    expect(favourUnplayed(deck, () => 1)).toEqual(deck);
    expect(favourUnplayed(deck, () => 0.02)).toEqual(deck);
    expect(favourUnplayed([], () => 1)).toEqual([]);
  });

  it('keeps every Song once and the places of each Collection, also when one Collection is all played', () => {
    const deck = shuffle([...songs('old', 30), ...songs('new', 10)], seededRandom());
    const favoured = favourUnplayed(deck, (songId) => (songId.startsWith('old') ? 0.02 : 1));

    expect(codesOf(favoured)).toEqual(codesOf(deck));
    expect(new Set(favoured)).toEqual(new Set(deck));
  });

  it('puts mostly new Songs first, with a few played ones between them', () => {
    const random = seededRandom();
    const pool = songs('mixed', 200);
    const played = new Set(pool.slice(0, 100).map(({ songId }) => songId));
    const SHUFFLES = 200;
    const FIRST_SONGS = 40;
    const playedShare =
      Array.from({ length: SHUFFLES }, () =>
        favourUnplayed(shuffle(pool, random), (songId) => (played.has(songId) ? 0.18 : 1))
          .slice(0, FIRST_SONGS)
          .filter(({ songId }) => played.has(songId)),
      ).flat().length /
      (SHUFFLES * FIRST_SONGS);

    expect(playedShare).toBeGreaterThan(0.1);
    expect(playedShare).toBeLessThan(0.25);
  });
});
