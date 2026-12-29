import type { LoadedCollection } from '../collections/loadCollections';
import { createYearCheckSongs } from './yearCheckSongs';

const collectionOf = (songId: string): LoadedCollection => ({
  code: 'a',
  name: 'A',
  color: '#FFD23F',
  icon: 'vinyl',
  available: true,
  broken: false,
  skipped: 0,
  rows: [
    {
      songId,
      sources: { spotifyId: songId },
      title: 'Song',
      artist: 'Band',
      year: 1990,
      yearStatus: undefined,
      proposedMusicBrainz: undefined,
      proposedAi: undefined,
    },
  ],
});

describe('the song list of the Year check', () => {
  it('is read again 60 seconds after the last read, and not before', async () => {
    let nowMs = 1_000_000;
    let collections = [collectionOf('OLD')];
    const yearCheckSongs = createYearCheckSongs({
      catalog: async () => ({ collections, picked: [], unevenSongs: [], skippedConfirmed: [], disputedSongs: [] }),
      hasAi: false,
      now: () => nowMs,
    });

    const cachedIds = async (): Promise<string[]> => (await yearCheckSongs.cached()).songs.map(({ songId }) => songId);

    expect(await cachedIds()).toEqual(['OLD']);
    collections = [collectionOf('NEW')];
    nowMs += 59_999;
    expect(await cachedIds()).toEqual(['OLD']);
    nowMs += 1;
    expect(await cachedIds()).toEqual(['NEW']);
  });
});
