import { KvStore } from '../core';
import * as errorTracking from '../core/errorTracking';
import { SAVED_RENAMES } from '../core/kv/savedData';
import { card, lobby, runningGame } from '../testing/gameFixtures';
import savedGame from './fixtures/saved-game.json';
import { createGameDocument } from './gameStore';
import { newGame, type GameState, type PlayingGame, type Turn } from './state';
import { claimSteal, startSteal } from './steal';
import { placingTurnOf, playingGame, withTurn } from './table';
import { endedTurn, giveAnswer, reveal } from './turn';

type SavedGame = { dataVersion: number; data: Record<string, unknown> };

const NOW = 1_000_000;

const placing = runningGame(lobby('Kasia', 'Ola', 'Tomek'), [
  card(1, 1980),
  card(2, 1970),
  card(3, 2000),
  card(4, 1990),
]);

const gameInStealWindow = (): PlayingGame => {
  const { phase, players, table, result } = placing;

  return {
    ...startSteal(giveAnswer(placing, 'p2', 1), NOW),
    undo: [{ move: 'answer', player: 'p2', snapshot: { phase, players, table, result }, drawn: [card(4, 1990)] }],
  };
};

describe('the saved game document', () => {
  const game = gameInStealWindow();
  let store: KvStore;
  let logged: jest.SpyInstance;
  let captured: jest.SpyInstance;

  const saved = async (): Promise<SavedGame> => (await store.get<SavedGame>('game'))!.value;
  const readAgain = (): Promise<GameState> => createGameDocument(store).get();

  beforeEach(async () => {
    store = new KvStore(':memory:');
    logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    captured = jest.spyOn(errorTracking, 'captureError').mockImplementation(() => undefined);
    await createGameDocument(store).set(game);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    store.close();
  });

  it('reads the whole game after a restart in the middle of a Turn', async () => {
    expect(await readAgain()).toEqual(game);
    expect(logged).not.toHaveBeenCalled();
    expect(captured).not.toHaveBeenCalled();
  });

  it.each<[string, Turn]>([
    ['placing', placing.table.turn],
    ['stealing', game.table.turn],
    ['revealed with an Answer', reveal(giveAnswer(placing, 'p2', 1)).table.turn],
    ['revealed with no Answer', endedTurn(placing.table.turn, 'timeout')],
  ])('reads a Turn back in the step %s', async (_step, turn) => {
    const inStep = withTurn(game, turn);
    await createGameDocument(store).set(inStep);

    expect(await readAgain()).toEqual(inStep);
    expect(logged).not.toHaveBeenCalled();
  });

  it('opens an empty Lobby for a game whose Cards have no sources', async () => {
    const withoutSources = JSON.parse(JSON.stringify(savedGame), (key, value: unknown) =>
      key === 'sources' ? undefined : value,
    ) as unknown;
    await store.put('game', withoutSources);

    expect(await readAgain()).toEqual(newGame());
  });

  it('reads the saved game of the repo. When this fails, raise `oldestVersion` of `game` and save fixtures/saved-game.json in the new shape', async () => {
    await store.put('game', savedGame);

    expect(await readAgain()).toMatchObject(savedGame.data);
    expect(logged).not.toHaveBeenCalled();
  });

  it('opens an empty lobby for a game of an older version, also when all its fields fit', async () => {
    const { data } = await saved();
    await store.put('game', { dataVersion: SAVED_RENAMES.game.oldestVersion - 1, data });

    expect(await readAgain()).toEqual(newGame());
  });

  it('opens an empty lobby for a game saved without a version', async () => {
    await store.put('game', (await saved()).data);

    expect(await readAgain()).toEqual(newGame());
  });

  it('does not fill a renamed field with a default: the game opens an empty lobby', async () => {
    const { dataVersion, data } = await saved();
    const { removed, ...rest } = data;
    await store.put('game', { dataVersion, data: { ...rest, removedPlayers: removed } });

    expect(await readAgain()).toEqual(newGame());
  });

  it('gives the reason to the log and the error tracker, with no Player key, no name and no Song', async () => {
    const { dataVersion, data } = await saved();
    const players = game.players.map((player) => ({ ...player, tokens: player.playerKey }));
    await store.put('game', { dataVersion, data: { ...data, players, phase: 'Kasia', target: 'Song 1' } });

    await readAgain();

    const reason =
      'The saved game does not fit this version of the app and starts empty: ' +
      'phase: invalid_value; players.*.tokens: invalid_type; target: invalid_type';
    expect(logged.mock.calls).toEqual([[`[kv] ${reason}`]]);
    expect(captured.mock.calls).toEqual([[new Error(reason)]]);
    expect(captured.mock.calls[0][0].cause).toBeUndefined();
  });

  it('does not reset the game when the store cannot be read', async () => {
    const before = await saved();
    const read = jest.spyOn(store, 'get').mockRejectedValue(new Error('disk I/O error'));
    const document = createGameDocument(store);

    await expect(document.get()).rejects.toThrow('disk I/O error');
    await expect(document.update((state) => state)).rejects.toThrow('disk I/O error');
    read.mockRestore();

    expect(await saved()).toEqual(before);
    expect(await document.get()).toEqual(game);
  });

  it('drops a Selection between two Cards of the same year of an older version, also in the undo steps, and keeps a Confirmed selection there', async () => {
    const [kasia, ola, tomek] = placing.players;
    const [first] = ola.timeline;
    const players = [kasia, { ...ola, timeline: [first, { ...first, songId: 'same-year' }] }, tomek];

    const readTurns = async (position: number | null, selection: number) => {
      const sameYears = { ...withTurn(placing, { ...placing.table.turn, position, selection } as Turn), players };
      const { phase, table, result } = sameYears;
      const undo = [{ move: 'trade' as const, player: null, snapshot: { phase, players, table, result }, drawn: [] }];
      await createGameDocument(store).set({ ...sameYears, undo });
      const read = playingGame(await readAgain());

      return [read, read.undo[0].snapshot].map(({ table: { turn } }) => {
        const placed = placingTurnOf({ ...read.table, turn });

        return { position: placed.position, selection: placed.selection };
      });
    };

    const twice = <T>(turn: T): T[] => [turn, turn];

    expect(await readTurns(null, 1)).toEqual(twice({ position: null, selection: null }));
    expect(await readTurns(null, 2)).toEqual(twice({ position: null, selection: 2 }));
    expect(await readTurns(1, 1)).toEqual(twice({ position: 1, selection: 1 }));
  });

  it('gives the Thief of a game saved before the taps no Selection, also in the undo steps', async () => {
    const claimed = claimSteal(game, 'p1', NOW);
    const { phase, players, table, result } = claimed;
    const step = { move: 'steal', player: 'p1', snapshot: { phase, players, table, result }, drawn: [] };
    const { dataVersion } = await saved();
    const data = JSON.parse(JSON.stringify({ ...claimed, undo: [step] }).replaceAll(',"selection":null', '')) as object;
    await store.put('game', { dataVersion, data });

    const read = playingGame(await readAgain());

    expect(JSON.stringify(data)).toContain('"thief":{"playerId":"p1","selecting":true}');
    expect([read, read.undo[0].snapshot].map(({ table: { turn } }) => turn)).toEqual([
      claimed.table.turn,
      claimed.table.turn,
    ]);
  });
});
