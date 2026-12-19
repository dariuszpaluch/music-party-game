import type { Song, CollectionCode } from '../../shared/collections';
import type { SongSource } from '../../shared/songs';
import type { YearsMap } from '../../shared/years';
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

export const resolveYear = (
  printed: ReadonlyMap<string, number>,
  years: YearsMap,
  spotifyId: string,
  collectionYear: number | undefined,
): { year: number | undefined; source: SongSource; unsure: boolean } => {
  const entry = years[spotifyId];
  const printedYear = printed.get(spotifyId);

  if (entry?.status === 'fixed') {
    return { year: entry.year, source: 'fixed', unsure: false };
  }

  if (printedYear !== undefined) {
    return { year: printedYear, source: 'printed', unsure: false };
  }

  if (entry?.status === 'ok') {
    return { year: entry.year, source: 'musicbrainz', unsure: false };
  }

  return { year: collectionYear, source: 'spotify', unsure: entry?.status === 'unsure' };
};

export const isComplete = (card: Song): card is Song & { year: number } =>
  card.title !== '' && card.artist !== '' && card.year !== undefined;

/** The first collection in the list wins for title and artist. For the year, see `resolveYear`. */
export const buildDeck = (
  collections: readonly LoadedCollection[],
  picked: readonly CollectionCode[],
  random: () => number = Math.random,
  years: YearsMap = {},
  switchedOff: readonly string[] = [],
): { cards: Song[]; skipped: number } => {
  const printed = printedYears(collections);
  const yearOf = (spotifyId: string, collectionYear: number | undefined) =>
    resolveYear(printed, years, spotifyId, collectionYear).year;
  const bySpotifyId = new Map<string, Song>();
  let skipped = 0;
  collections
    .filter(({ code }) => picked.includes(code))
    .forEach(({ code, rows, skipped: left }) => {
      skipped += left;
      rows.forEach(({ spotifyId, year, ...song }) => {
        if (switchedOff.includes(spotifyId)) {
          return;
        }

        const card = bySpotifyId.get(spotifyId);

        if (card) {
          card.collections.push(code);
        } else {
          bySpotifyId.set(spotifyId, { spotifyId, ...song, year: yearOf(spotifyId, year), collections: [code] });
        }
      });
    });

  return { cards: shuffle([...bySpotifyId.values()], random), skipped };
};
