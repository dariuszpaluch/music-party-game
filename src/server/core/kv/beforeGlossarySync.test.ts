import { cpSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { STEAL_MS } from '../../../shared/game';
import { createCollections } from '../../collections/collectionRoutes';
import { createGameDocument } from '../../game/gameStore';
import { createFakeMusic } from '../../music/fakeMusic';
import { createMusicRoutes } from '../../music/musicRoutes';
import { createSpotifyMusic } from '../../music/spotifyMusic';
import { createSongEdits } from '../../songs/songEdits';
import { createSwitchedOffSongs } from '../../songs/switchedOffSongs';
import { moveFixedYears } from '../../years/moveFixedYears';
import { KvStore } from './KvStore';
import { readSavedData, SAVED_RENAMES } from './savedData';

const FIXTURES = path.join(__dirname, 'fixtures/before-glossary-sync');
const COLLECTIONS = path.join(FIXTURES, 'collections');
const OLD_KEYS = ['game', 'decks', 'songEdits', 'disabledSongs', 'years', 'music', 'spotify-auth'] as const;

type OldCard = { trackId: string };
type OldTurn = {
  gap: number;
  selected: number | null;
  thief: { playerId: string };
  steals: { gap: number }[];
  stealEndsAt: number | null;
  stealRemaining: number | null;
  stealMs: number;
};
type OldGame = {
  players: { id: string; token: string }[];
  removed: { id: string; token: string }[];
  table: { pending: string[]; editions: string[]; discard: OldCard[]; lastTrade: { card: OldCard }; turn: OldTurn };
  undo: { snapshot: { table: { turn: OldTurn } } }[];
};

const fixture = <T = unknown>(key: (typeof OLD_KEYS)[number]): T =>
  JSON.parse(readFileSync(path.join(FIXTURES, `${key}.json`), 'utf8')) as T;
const oldGame = fixture<OldGame>('game');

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
  afterEach(() => store.close());

  it('reads the game with the Player keys, the Turn skip, the Dropped cards and the last trade', async () => {
    const game = await createGameDocument(store).get();

    expect(game.players.map(({ id, playerKey }) => [id, playerKey])).toEqual(
      oldGame.players.map(({ id, token }) => [id, token]),
    );
    expect(game.removed).toEqual(oldGame.removed.map(({ id, token }) => ({ id, playerKey: token })));
    expect(game.settings.times).toEqual({
      selection: 45,
      answerVoice: 12,
      answerType: 25,
      steal: 15,
      thiefSelection: 11,
      autoAdvance: 30,
    });
    expect(game.table).toMatchObject({
      turnSkip: oldGame.table.pending,
      collections: oldGame.table.editions,
      droppedCards: oldGame.table.discard.map(({ trackId }) => expect.objectContaining({ spotifyId: trackId })),
      lastTrade: { card: { spotifyId: oldGame.table.lastTrade.card.trackId } },
    });
  });

  it('reads the turn in the middle of a steal window, with the Thief still selecting', async () => {
    const { turn } = (await createGameDocument(store).get()).table!;

    expect(turn).toMatchObject({
      step: 'stealing',
      position: oldGame.table.turn.gap,
      thief: { playerId: oldGame.table.turn.thief.playerId, selecting: true },
      clock: { name: 'thiefSelection' },
    });
  });

  it('reads the old Steal window fields as one Deadline, in the turn and in the undo snapshots', async () => {
    const game = await createGameDocument(store).get();
    const window = ({ stealEndsAt, stealRemaining, stealMs }: OldTurn) => ({
      endsAt: stealEndsAt,
      leftMs: stealRemaining,
      ms: stealMs,
    });

    expect(game.table!.turn.stealWindow).toEqual({ endsAt: null, leftMs: 600_000, ms: 600_000 });
    expect(game.undo.map(({ snapshot }) => snapshot.table!.turn.stealWindow)).toEqual(
      oldGame.undo.map(({ snapshot }) => window(snapshot.table.turn)),
    );
    expect(game.table!.turn).not.toHaveProperty('stealEndsAt');
  });

  it('reads a Steal window saved with only some of the old fields, with the old defaults', async () => {
    const without = (turn: OldTurn, ...keys: (keyof OldTurn)[]): Partial<OldTurn> =>
      Object.fromEntries(Object.entries(turn).filter(([key]) => !keys.includes(key as keyof OldTurn)));
    const droppedInUndo: Record<number, (keyof OldTurn)[]> = {
      0: ['stealRemaining', 'stealMs'],
      2: ['stealMs'],
      4: ['stealMs'],
    };
    const partial = {
      ...oldGame,
      table: { ...oldGame.table, turn: without(oldGame.table.turn, 'stealRemaining', 'stealMs') },
      undo: oldGame.undo.map(({ snapshot, ...step }, index) => ({
        ...step,
        snapshot: {
          ...snapshot,
          table: { ...snapshot.table, turn: without(snapshot.table.turn, ...(droppedInUndo[index] ?? [])) },
        },
      })),
    };
    await store.put('game', partial);

    const game = await createGameDocument(store).get();
    const windows = [0, 2, 4].map((index) => game.undo[index].snapshot.table!.turn.stealWindow);

    expect(game.table!.turn.stealWindow).toEqual({ endsAt: null, leftMs: null, ms: STEAL_MS });
    expect(windows).toEqual([
      { endsAt: null, leftMs: null, ms: STEAL_MS },
      { endsAt: oldGame.undo[2].snapshot.table.turn.stealEndsAt, leftMs: null, ms: STEAL_MS },
      { endsAt: null, leftMs: null, ms: STEAL_MS },
    ]);
  });

  it('reads the old undo moves answer (Verdict) and lock-in as verdict and answer', async () => {
    const { undo } = await createGameDocument(store).get();

    expect(undo.map(({ move }) => move)).toEqual([
      'ask-yes',
      'answer',
      'pass',
      'reveal',
      'verdict',
      'next',
      'ask-no',
      'steal',
      'steal',
      'reveal',
      'next',
      'answer',
      'reveal',
      'next',
      'omit-song',
      'repeat-turn',
      'skip',
      'trade',
      'answer',
      'steal',
    ]);
  });

  it('reads the turns saved in the undo snapshots', async () => {
    const turns = (await createGameDocument(store).get()).undo.map(({ snapshot }) => snapshot.table!.turn);
    const oldTurns = oldGame.undo.map(({ snapshot }) => snapshot.table.turn);

    expect(new Set(turns.map(({ clock }) => clock?.name))).toEqual(
      new Set([undefined, 'selection', 'ask', 'answerStep', 'thiefSelection', 'autoAdvance']),
    );
    expect(new Set(turns.map(({ step }) => step))).toEqual(new Set(['placing', 'stealing', 'revealed']));
    expect(turns.some(({ autoAdvanceStopped }) => autoAdvanceStopped)).toBe(true);
    expect(turns.map(({ selection }) => selection)).toEqual(oldTurns.map(({ selected }) => selected));
    expect(turns.map(({ position }) => position)).toEqual(oldTurns.map(({ gap }) => gap));
    expect(turns.flatMap(({ steals }) => steals.map(({ position }) => position))).toEqual(
      oldTurns.flatMap(({ steals }) => steals.map(({ gap }) => gap)),
    );
  });

  it('reads the picked Collections, the song edits and the Switched-off songs', async () => {
    const collections = createCollections({
      store,
      dir: COLLECTIONS,
      switchedOff: async () => [],
      edits: async () => ({}),
    });

    expect((await collections.catalog()).picked).toEqual(fixture<{ picked: string[] }>('decks').picked);
    expect(await createSongEdits({ store }).get()).toEqual(fixture('songEdits'));
    expect(await createSwitchedOffSongs({ store }).list()).toEqual(fixture('disabledSongs'));
  });

  it('moves the Fixed years saved under the old names into the collection files and keeps only the one of a printed song', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'glossary-years-'));
    cpSync(COLLECTIONS, dir, { recursive: true });
    const log = jest.fn();

    try {
      await moveFixedYears({ store, dir, log });

      expect(readFileSync(path.join(dir, 'zz02.csv'), 'utf8')).toContain(
        ',Zespol Online,Utwor 4,1984,spotify,https://open.spotify.com/track/ONLINE0000000000000004,yes',
      );
      expect(readFileSync(path.join(dir, 'zz01.csv'))).toEqual(readFileSync(path.join(COLLECTIONS, 'zz01.csv')));
      expect(log).toHaveBeenCalledWith(expect.stringContaining('PRINT00000000000000040'));
      expect(readSavedData((await store.get('years'))?.value, SAVED_RENAMES.years)).toEqual({
        PRINT00000000000000040: { collectionYear: 2000, status: 'fixed', year: 2000 },
      });
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it('reads the music settings with the Reveal volume and the Quiet volume, and the Spotify login', async () => {
    const music = createMusicRoutes({ music: createFakeMusic(), store });
    const spotify = createSpotifyMusic({ store, clientId: 'client', clientSecret: 'secret', fetchFn: jest.fn() });

    expect([await music.revealVolume(), await music.quietVolume()]).toEqual([70, 25]);
    expect(await spotify.connected()).toBe(true);
  });
});
