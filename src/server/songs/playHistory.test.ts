import { KvStore } from '../core';
import { createPlayHistory } from './playHistory';

describe('play history', () => {
  let store: KvStore;

  beforeEach(() => {
    store = new KvStore(':memory:');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    store.close();
  });

  it('gives a played Song a low chance that grows with each game, up to half the chance of a new Song', async () => {
    const history = createPlayHistory({ store });
    await history.finishGame(['played']);
    const chances: number[] = [];

    for (let game = 0; game < 6; game += 1) {
      const chanceOf = await history.chances();
      expect(chanceOf('new')).toBe(1);
      chances.push(chanceOf('played'));
      await history.finishGame([]);
    }

    expect(chances.map((chance) => Number(chance.toFixed(2)))).toEqual([0.02, 0.08, 0.18, 0.32, 0.5, 0.5]);
  });

  it('starts again from the lowest chance when the Song is in another game', async () => {
    const history = createPlayHistory({ store });
    await history.finishGame(['song']);
    await history.finishGame([]);
    await history.finishGame(['song']);

    expect((await history.chances())('song')).toBeCloseTo(0.02);
  });

  it('counts a Song added during a game to that game, and keeps its chance above 0 when the game never started', async () => {
    const history = createPlayHistory({ store });
    await history.addSong('song');
    expect((await history.chances())('song')).toBeCloseTo(0.02);
    await history.finishGame([]);

    expect((await history.chances())('song')).toBeCloseTo(0.02);
  });

  it('is there after a server restart', async () => {
    await createPlayHistory({ store }).finishGame(['song']);

    expect((await createPlayHistory({ store }).chances())('song')).toBeCloseTo(0.02);
  });

  it('starts empty when the saved value is broken, so a game can still start', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await store.put('playHistory', 'broken');

    expect((await createPlayHistory({ store }).chances())('song')).toBe(1);
  });
});
