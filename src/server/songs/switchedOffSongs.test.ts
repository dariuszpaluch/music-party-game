import { KvStore } from '../core';
import { createSwitchedOffSongs } from './switchedOffSongs';

describe('switched-off songs', () => {
  it('reads the list saved under the old kv key `disabledSongs`, and saves it under the new key', async () => {
    const store = new KvStore(':memory:');
    await store.put('disabledSongs', ['AAAAAAAAAAAAAAAAAAAAA1']);
    const songs = createSwitchedOffSongs({ store });

    expect(await songs.list()).toEqual(['AAAAAAAAAAAAAAAAAAAAA1']);
    await songs.add('AAAAAAAAAAAAAAAAAAAAA2');
    expect((await store.get<string[]>('switchedOffSongs'))?.value).toEqual([
      'AAAAAAAAAAAAAAAAAAAAA1',
      'AAAAAAAAAAAAAAAAAAAAA2',
    ]);
    store.close();
  });
});
