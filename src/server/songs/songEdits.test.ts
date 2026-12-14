import { KvStore } from '@home/core';

import type { LoadedEdition } from '../decks/loadEditions';
import { applyEdits, createSongEdits } from './songEdits';

const edition: LoadedEdition = {
  code: 'aaae0001',
  name: 'Original',
  color: '#FFD23F',
  icon: 'vinyl',
  printed: true,
  available: true,
  broken: false,
  skipped: 0,
  rows: [
    { trackId: 'A', title: 'Old', artist: 'Band', year: 1990 },
    { trackId: 'B', title: 'Other', artist: 'Group', year: 1991 },
  ],
};

describe('song edits', () => {
  it('replaces title and artist of the edited track only', () => {
    const [result] = applyEdits([edition], { A: { title: 'New', artist: 'The Band' } });
    expect(result.rows).toEqual([{ trackId: 'A', title: 'New', artist: 'The Band', year: 1990 }, edition.rows[1]]);
    expect(edition.rows[0].title).toBe('Old');
  });

  it('saves an edit in the kv store', async () => {
    const edits = createSongEdits({ store: new KvStore(':memory:') });
    await edits.set('A', { title: 'New', artist: 'X' });
    expect(await edits.get()).toEqual({ A: { title: 'New', artist: 'X' } });
  });
});
