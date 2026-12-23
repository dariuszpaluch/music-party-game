import { mkdtemp, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';

import { MusicError, type MusicBackend } from '../server/music/musicPlayer';
import type { CollectionCode } from '../shared/collections';

const TEST_COLLECTIONS: { code: CollectionCode; from: number; to: number; linkOnly?: boolean }[] = [
  { code: 'sim-big-1', from: 0, to: 150 },
  { code: 'sim-big-2', from: 100, to: 250 },
  { code: 'sim-small', from: 1000, to: 1010 },
  { code: 'sim-links-big', from: 2000, to: 2150, linkOnly: true },
  { code: 'sim-links-small', from: 3000, to: 3010, linkOnly: true },
];

export const BIG_COLLECTIONS: CollectionCode[] = ['sim-big-1', 'sim-big-2', 'sim-links-big'];
export const SMALL_COLLECTIONS: CollectionCode[] = ['sim-small', 'sim-links-small'];

const yearOf = (n: number): number => 1950 + ((n * 37) % 70);
const linkOf = (n: number): string => `https://open.spotify.com/track/T${String(n).padStart(21, '0')}`;
const numberOf = (spotifyId: string): number => Number(spotifyId.slice(1));

export const spotifyFails = (spotifyId: string): boolean =>
  numberOf(spotifyId) >= 2000 && numberOf(spotifyId) % 11 === 5;

const spotifyFlaky = (spotifyId: string): boolean => numberOf(spotifyId) >= 2000 && numberOf(spotifyId) % 11 === 7;

export const createFakeSongData = (): MusicBackend['track'] => {
  const failedOnce = new Set<string>();

  return async (spotifyId) => {
    if (spotifyFlaky(spotifyId) && !failedOnce.has(spotifyId)) {
      failedOnce.add(spotifyId);

      throw new MusicError('failed');
    }

    const n = numberOf(spotifyId);
    const id = String(n).padStart(4, '0');

    return spotifyFails(spotifyId) ? null : { title: `Song-${id}`, artist: `Artist-${id}`, year: yearOf(n) };
  };
};

export const writeTestCollections = async (): Promise<string> => {
  const dir = await mkdtemp(path.join(tmpdir(), 'music-party-sim-'));
  await Promise.all(
    TEST_COLLECTIONS.map(({ code, from, to, linkOnly }) => {
      const rows = Array.from({ length: to - from }, (_, i) => {
        const n = from + i;
        const year = yearOf(n);
        const id = String(n).padStart(4, '0');

        return `Artist-${id},Song-${id},${year},${linkOf(n)}`;
      });

      return writeFile(
        path.join(dir, `${code}.csv`),
        linkOnly
          ? ['spotify', ...Array.from({ length: to - from }, (_, i) => linkOf(from + i))].join('\n')
          : ['artist,title,year,spotify', ...rows].join('\n'),
      );
    }),
  );

  return dir;
};
