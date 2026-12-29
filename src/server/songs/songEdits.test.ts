import type { LoadedCollection } from '../collections/loadCollections';
import { KvStore } from '../core';
import { applyEdits, createSongEdits } from './songEdits';

const collection: LoadedCollection = {
  code: 'fx-oldies',
  name: 'Oldies',
  color: '#FFD23F',
  icon: 'vinyl',
  available: true,
  broken: false,
  skipped: 0,
  rows: [
    {
      songId: 'A',
      sources: { spotifyId: 'A' },
      title: 'Old',
      artist: 'Band',
      year: 1990,
      yearStatus: undefined,
      proposedMusicBrainz: undefined,
      proposedAi: undefined,
    },
    {
      songId: 'B',
      sources: { spotifyId: 'B' },
      title: 'Other',
      artist: 'Group',
      year: 1991,
      yearStatus: undefined,
      proposedMusicBrainz: undefined,
      proposedAi: undefined,
    },
  ],
};

describe('song edits', () => {
  it('replaces title and artist of the edited song only', () => {
    const [result] = applyEdits([collection], { A: { title: 'New', artist: 'The Band' } });
    expect(result.rows).toEqual([
      {
        songId: 'A',
        sources: { spotifyId: 'A' },
        title: 'New',
        artist: 'The Band',
        year: 1990,
        yearStatus: undefined,
        proposedMusicBrainz: undefined,
        proposedAi: undefined,
      },
      collection.rows[1],
    ]);
    expect(collection.rows[0].title).toBe('Old');
  });

  it('saves an edit in the kv store', async () => {
    const edits = createSongEdits({ store: new KvStore(':memory:') });
    await edits.set('A', { title: 'New', artist: 'X' });
    expect(await edits.get()).toEqual({ A: { title: 'New', artist: 'X' } });
  });
});
