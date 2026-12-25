import { cpSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { createCollections } from '../../collections/collectionRoutes';
import { createGameDocument } from '../../game/gameStore';
import { newGame } from '../../game/state';
import { createMusicSettings } from '../../music/musicSettings';
import { createSpotifyMusic } from '../../music/spotifyMusic';
import { createSongEdits } from '../../songs/songEdits';
import { createSwitchedOffSongs } from '../../songs/switchedOffSongs';
import { moveFixedYears } from '../../years/moveFixedYears';
import { KvStore } from './KvStore';

const FIXTURES = path.join(__dirname, 'fixtures/before-glossary-sync');
const COLLECTIONS = path.join(FIXTURES, 'collections');
const OLD_KEYS = ['game', 'decks', 'songEdits', 'disabledSongs', 'years', 'music', 'spotify-auth'] as const;

const fixture = <T = unknown>(key: (typeof OLD_KEYS)[number]): T =>
  JSON.parse(readFileSync(path.join(FIXTURES, `${key}.json`), 'utf8')) as T;

const storeWithFixtures = async (): Promise<KvStore> => {
  const store = new KvStore(':memory:');
  await Promise.all(OLD_KEYS.map((key) => store.put(key, fixture(key))));

  return store;
};

describe('kv data saved before the glossary sync', () => {
  let store: KvStore;

  beforeEach(async () => {
    store = await storeWithFixtures();
  });
  afterEach(() => {
    jest.restoreAllMocks();
    store.close();
  });

  it('opens an empty lobby for the game, and leaves every other document as it was saved', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const game = createGameDocument(store);

    expect(await game.get()).toEqual(newGame());
    await game.update((state) => ({ ...state, target: 7 }));

    const others = OLD_KEYS.filter((key) => key !== 'game');
    const kept = await Promise.all(others.map(async (key) => [key, (await store.get(key))?.value]));
    expect(kept).toEqual(others.map((key) => [key, fixture(key)]));
  });

  it('reads the picked Collections, the song edits and the Switched-off songs', async () => {
    const collections = createCollections({
      store,
      dir: COLLECTIONS,
      switchedOff: async () => [],
      edits: async () => ({}),
      chances: async () => () => 1,
    });

    expect((await collections.catalog()).picked).toEqual(fixture<{ picked: string[] }>('decks').picked);
    expect(await createSongEdits({ store }).get()).toEqual(fixture('songEdits'));
    expect(await createSwitchedOffSongs({ store }).list()).toEqual(fixture('disabledSongs'));
  });

  it('moves the Fixed years saved under the old names into the collection files', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'glossary-years-'));
    cpSync(COLLECTIONS, dir, { recursive: true });
    const log = jest.fn();

    try {
      await moveFixedYears({ store, dir, log });

      expect(readFileSync(path.join(dir, 'zz02.csv'), 'utf8')).toContain(
        ',Zespol Online,Utwor 4,1984,spotify,https://open.spotify.com/track/ONLINE0000000000000004,confirmed',
      );
      expect(readFileSync(path.join(dir, 'zz01.csv'), 'utf8')).toContain(
        ',Piosenka 40,2000,card,https://open.spotify.com/track/PRINT00000000000000040,confirmed',
      );
      expect(log).not.toHaveBeenCalled();
      expect(await store.get('years')).toBeNull();
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it('reads the music settings with the Reveal volume and the Quiet volume, and the Spotify login', async () => {
    const { revealVolume, quietVolume } = await createMusicSettings(store).get();
    const spotify = createSpotifyMusic({ store, clientId: 'client', clientSecret: 'secret', fetchFn: jest.fn() });

    expect([revealVolume, quietVolume]).toEqual([70, 25]);
    expect(await spotify.connected()).toBe(true);
  });
});
