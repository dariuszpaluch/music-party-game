import { OLD_PLAYER_COLORS, PLAYER_COLORS } from '../../shared/game';
import { KvStore } from '../core';
import { createGameDocument } from './gameStore';
import { start } from './startGame';
import { gameSchema, newGame } from './state';
import { nextUndo } from './undo';

const player = (id: string, avatar?: string) => ({
  id,
  name: id,
  color: '#fff',
  playerKey: `k-${id}`,
  joinedAt: '2026-12-07T18:00:00.000Z',
  ...(avatar ? { avatar } : {}),
});

const startedGame = () =>
  start(gameSchema.parse({ ...newGame(), players: [{ ...player('p1', 'avatar-1'), phone: true, tokens: 2 }] }), {
    cards: Array.from({ length: 30 }, (_, n) => ({
      spotifyId: `t${n}`,
      title: `Song ${n}`,
      artist: 'Band',
      year: 1990,
    })),
    collections: ['fx-oldies'],
    random: () => 0.5,
  });

describe('gameSchema', () => {
  it('gives players of a game saved before the avatars a free avatar each, and keeps the avatars that exist', () => {
    const old = {
      ...newGame(),
      players: [player('p1'), player('p2', 'avatar-1'), player('p3')],
    };

    expect(gameSchema.parse(old).players.map((p) => p.avatar)).toEqual(['avatar-2', 'avatar-1', 'avatar-3']);
  });

  it('gives a game saved with the old player colours the new colour of the same index, in the players and in the undo steps', () => {
    const old = (i: number) => ({ ...player(`p${i}`, 'avatar-1'), color: OLD_PLAYER_COLORS[i].toLowerCase() });
    const step = {
      move: 'skip',
      player: null,
      snapshot: { phase: 'playing', players: [old(1)], table: null, result: null },
      drawn: [],
    };
    const saved = { ...newGame(), players: [old(0), old(2), { ...old(1), color: '#123456' }], undo: [step] };

    const read = gameSchema.parse(saved);

    expect(read.players.map((p) => p.color)).toEqual([PLAYER_COLORS[0], PLAYER_COLORS[2], '#123456']);
    expect(read.undo[0].snapshot.players[0].color).toBe(PLAYER_COLORS[1]);
    expect(gameSchema.parse(read).players.map((p) => p.color)).toEqual(read.players.map((p) => p.color));
  });

  it('gives a player with an avatar name that does not exist (a game of an older version) a free avatar', () => {
    const saved = {
      ...newGame(),
      players: [player('p1', 'kasia'), player('p2', 'rudy'), player('p3', 'avatar-2')],
    };

    expect(gameSchema.parse(saved).players.map((p) => p.avatar)).toEqual(['avatar-1', 'avatar-3', 'avatar-2']);
  });

  it('reads a game with avatars as it is', () => {
    const saved = { ...newGame(), players: [player('p1', 'avatar-12')] };

    expect(gameSchema.parse(saved).players[0].avatar).toBe('avatar-12');
  });

  it('reads a game saved before the verdicts: a mid-reveal turn and an undo step with the old `correct` answer', () => {
    const card = { spotifyId: 'x', title: 'Song', artist: 'Band', year: 1990 };
    const oldTurn = {
      playerId: 'p1',
      card,
      step: 'revealed',
      position: 0,
      pickedGap: null,
      outcome: 'right',
      cover: null,
      problem: null,
      answer: { title: 'Song', artist: 'Band', correct: true, tokenGranted: true },
      steals: [],
      stealEndsAt: null,
      stealMs: 15000,
      stealRemaining: null,
      stolenBy: null,
    };
    const table = {
      collections: [],
      deck: [],
      droppedCards: [],
      order: ['p1'],
      turnIndex: 0,
      round: 1,
      turn: oldTurn,
    };
    const old = {
      ...newGame(),
      phase: 'playing',
      players: [player('p1', 'avatar-12')],
      table,
      undo: [
        {
          move: 'reveal',
          player: null,
          snapshot: {
            phase: 'playing',
            players: [player('p1', 'avatar-12')],
            table: { ...table, turn: { ...oldTurn, answer: { ...oldTurn.answer, correct: false } } },
            result: null,
          },
          drawn: [],
        },
      ],
    };

    const game = gameSchema.parse(old);

    expect(game.table?.turn.answer).toEqual({
      title: 'Song',
      artist: 'Band',
      mode: 'type',
      verdict: 'given',
      tokenGranted: true,
    });
    expect(game.table?.turn.thief).toBeNull();
    expect(game.table?.turn.clock).toBeNull();
    expect(game.undo[0].snapshot.table?.turn.answer?.verdict).toBe('none');
  });

  it('gives the turn of a game saved before the turn ids a random id, and keeps an id that is there', () => {
    const card = (n: number) => ({
      spotifyId: `t${n}`,
      title: `Song ${n}`,
      artist: 'Band',
      year: 1990 + n,
    });
    const lobby = {
      ...newGame(),
      players: [{ ...player('p1', 'avatar-1'), phone: true, tokens: 2, timeline: [] }],
    };
    const started = start(gameSchema.parse(lobby), {
      cards: Array.from({ length: 30 }, (_, n) => card(n)),
      collections: [],
      random: () => 0.5,
    });
    const { id, ...withoutId } = started.table!.turn;

    const old = gameSchema.parse({
      ...started,
      table: { ...started.table, turn: withoutId },
    });

    expect(old.table?.turn.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(gameSchema.parse(started).table?.turn.id).toBe(id);
  });
});

describe('the saved game document', () => {
  it('reads the Collections of a game saved under the old key `table.editions`, also in the undo steps', async () => {
    const lobby = gameSchema.parse({
      ...newGame(),
      players: [{ ...player('p1', 'avatar-1'), phone: true, tokens: 2, timeline: [] }],
    });
    const started = start(lobby, {
      cards: Array.from({ length: 30 }, (_, n) => ({
        spotifyId: `t${n}`,
        title: `Song ${n}`,
        artist: 'Band',
        year: 1990,
      })),
      collections: ['fx-oldies'],
      random: () => 0.5,
    });
    const { collections, ...table } = started.table!;
    const oldTable = { ...table, editions: collections };
    const store = new KvStore(':memory:');
    await store.put('game', {
      ...started,
      table: oldTable,
      undo: [{ move: 'skip', player: null, snapshot: { ...started, table: oldTable, undo: [] }, drawn: [] }],
    });

    const game = await createGameDocument(store).get();

    expect(game.table?.collections).toEqual(['fx-oldies']);
    expect(game.undo[0].snapshot.table?.collections).toEqual(['fx-oldies']);
    store.close();
  });

  it('reads the Player keys and the Turn skips of a game saved under the old keys, also in the undo steps', async () => {
    const lobby = gameSchema.parse({
      ...newGame(),
      players: [{ ...player('p1', 'avatar-1'), phone: true, tokens: 2, timeline: [] }],
    });
    const started = start(lobby, {
      cards: Array.from({ length: 30 }, (_, n) => ({
        spotifyId: `t${n}`,
        title: `Song ${n}`,
        artist: 'Band',
        year: 1990,
      })),
      collections: ['fx-oldies'],
      random: () => 0.5,
    });
    const players = started.players.map(({ playerKey, ...rest }) => ({ ...rest, token: playerKey }));
    const { turnSkip: _turnSkip, ...table } = started.table!;
    const oldTable = { ...table, pending: ['p1'] };
    const store = new KvStore(':memory:');
    await store.put('game', {
      dataVersion: 1,
      data: {
        ...started,
        players,
        removed: [{ id: 'gone', token: 'key-of-gone' }],
        table: oldTable,
        undo: [{ move: 'skip', player: null, snapshot: { ...started, players, table: oldTable }, drawn: [] }],
      },
    });

    const game = await createGameDocument(store).get();

    expect(game.players[0].playerKey).toBe('k-p1');
    expect(game.removed).toEqual([{ id: 'gone', playerKey: 'key-of-gone' }]);
    expect(game.table?.turnSkip).toEqual(['p1']);
    expect(game.undo[0].snapshot.players[0].playerKey).toBe('k-p1');
    expect(game.undo[0].snapshot.table?.turnSkip).toEqual(['p1']);
    store.close();
  });

  it('reads a game saved in the old turn step, also in the undo steps', async () => {
    const started = startedGame();
    const oldTable = { ...started.table!, turn: { ...started.table!.turn, step: 'guessing' } };
    const store = new KvStore(':memory:');
    await store.put('game', {
      dataVersion: 2,
      data: {
        ...started,
        table: oldTable,
        undo: [{ move: 'skip', player: null, snapshot: { ...started, table: oldTable }, drawn: [] }],
      },
    });

    const game = await createGameDocument(store).get();

    expect(game.table?.turn.step).toBe('placing');
    expect(game.undo[0].snapshot.table?.turn.step).toBe('placing');
    store.close();
  });

  it('reads the Answer step clock and its times of a game saved under the old names, also in the undo steps', async () => {
    const started = startedGame();
    const clock = { name: 'title', endsAt: 1_000, leftMs: null, ms: 20_000 };
    const oldTable = { ...started.table!, turn: { ...started.table!.turn, clock } };
    const times = { gapPick: 60, titleVoice: 15, titleType: 25, steal: 10, thiefPick: 10, autoNext: 20 };
    const store = new KvStore(':memory:');
    await store.put('game', {
      dataVersion: 3,
      data: {
        ...started,
        settings: { ...started.settings, times },
        table: oldTable,
        undo: [{ move: 'skip', player: null, snapshot: { ...started, table: oldTable }, drawn: [] }],
      },
    });

    const game = await createGameDocument(store).get();

    expect(game.table?.turn.clock?.name).toBe('answerStep');
    expect(game.undo[0].snapshot.table?.turn.clock?.name).toBe('answerStep');
    expect(game.settings.times).toMatchObject({ answerVoice: 15, answerType: 25 });
    store.close();
  });

  it('reads the Dropped cards of a game saved under the old key `table.discard`, also in the undo steps', async () => {
    const started = startedGame();
    const dropped = [{ spotifyId: 'gone', title: 'Gone', artist: 'Band', year: 1980 }];
    const { droppedCards: _droppedCards, ...table } = started.table!;
    const oldTable = { ...table, discard: dropped };
    const store = new KvStore(':memory:');
    await store.put('game', {
      dataVersion: 4,
      data: {
        ...started,
        table: oldTable,
        undo: [{ move: 'skip', player: null, snapshot: { ...started, table: oldTable }, drawn: [] }],
      },
    });

    const game = await createGameDocument(store).get();

    expect(game.table?.droppedCards).toEqual(dropped);
    expect(game.undo[0].snapshot.table?.droppedCards).toEqual(dropped);
    store.close();
  });

  it('reads the undo steps of a game saved under the old move names, also the old `answer` of a Verdict', async () => {
    const started = startedGame();
    const step = (move: string) => ({ move, player: null, snapshot: started, drawn: [] });
    const store = new KvStore(':memory:');
    await store.put('game', {
      dataVersion: 5,
      data: { ...started, undo: [step('disable'), step('repeat'), step('answer')] },
    });

    const game = await createGameDocument(store).get();

    expect(game.undo.map(({ move }) => move)).toEqual(['omit-song', 'repeat-turn', 'verdict']);
    expect(nextUndo(game)).toEqual({ move: 'verdict', player: null, depth: 3 });
    store.close();
  });

  it('reads the Auto-advance clock, its stop and its time of a game saved under the old names, also in the undo steps', async () => {
    const started = startedGame();
    const clock = { name: 'autoNext', endsAt: 1_000, leftMs: null, ms: 30_000 };
    const { autoAdvanceStopped: _autoAdvanceStopped, ...turn } = started.table!.turn;
    const oldTable = { ...started.table!, turn: { ...turn, clock, autoNextStopped: true } };
    const { autoAdvance: _autoAdvance, ...times } = { ...started.settings.times, autoNext: 30 };
    const store = new KvStore(':memory:');
    await store.put('game', {
      dataVersion: 5,
      data: {
        ...started,
        settings: { ...started.settings, times },
        table: oldTable,
        undo: [{ move: 'skip', player: null, snapshot: { ...started, table: oldTable }, drawn: [] }],
      },
    });

    const game = await createGameDocument(store).get();

    for (const turn of [game.table?.turn, game.undo[0].snapshot.table?.turn]) {
      expect(turn).toMatchObject({ clock: { name: 'autoAdvance' }, autoAdvanceStopped: true });
    }

    expect(game.settings.times.autoAdvance).toBe(30);
    store.close();
  });

  it('reads the Positions of a game saved under the old key `gap`, also in the undo steps', async () => {
    const started = startedGame();
    const { position: _position, steals: _steals, ...turn } = started.table!.turn;
    const oldTurn = { ...turn, step: 'stealing', gap: 1, steals: [{ playerId: 'p2', gap: 0 }] };
    const oldTable = { ...started.table!, turn: oldTurn };
    const drawn = [{ spotifyId: 'top', title: 'Top', artist: 'Band', year: 1985 }];
    const store = new KvStore(':memory:');
    await store.put('game', {
      dataVersion: 6,
      data: {
        ...started,
        table: oldTable,
        undo: [{ move: 'steal', player: 'p2', snapshot: { ...started, table: oldTable }, drawn }],
      },
    });

    const game = await createGameDocument(store).get();

    for (const turn of [game.table?.turn, game.undo[0].snapshot.table?.turn]) {
      expect(turn).toMatchObject({ position: 1, steals: [{ playerId: 'p2', position: 0 }] });
      expect(turn).not.toHaveProperty('gap');
    }

    expect(game.undo[0].drawn).toEqual(drawn);
    store.close();
  });

  it('reads the cards of a game saved under the old key `trackId` in every place, also in the undo steps', async () => {
    const started = startedGame();
    const table = started.table!;
    const [dropped, traded, drawn] = table.deck;
    const turn = { ...table.turn, problem: 'song-unavailable' };
    const current = {
      ...started,
      table: { ...table, turn, droppedCards: [dropped], lastTrade: { id: 1, playerId: 'p1', card: traded } },
    };
    const game = { ...current, undo: [{ move: 'skip', player: null, snapshot: current, drawn: [drawn] }] };
    const saved = JSON.stringify(game)
      .replaceAll('"spotifyId":', '"trackId":')
      .replaceAll('"song-unavailable"', '"track-unavailable"');
    const store = new KvStore(':memory:');
    await store.put('game', { dataVersion: 7, data: JSON.parse(saved) });

    const read = await createGameDocument(store).get();

    expect(saved).toContain('"trackId":');
    expect(read).toEqual(gameSchema.parse(game));
    expect(read.players[0].timeline[0]).toHaveProperty('spotifyId');
    expect(read.undo[0].snapshot.table?.lastTrade?.card).toHaveProperty('spotifyId');
    expect(read.undo[0].snapshot.table?.turn.problem).toBe('song-unavailable');
    store.close();
  });

  it('reads a game saved in the middle of a Selection under the old names, also in the undo steps', async () => {
    const started = startedGame();
    const { selection: _selection, ...turn } = started.table!.turn;
    const clock = { name: 'gapPick', endsAt: 1_000, leftMs: null, ms: 45_000 };
    const oldTable = { ...started.table!, turn: { ...turn, position: 0, selected: 1, clock } };
    const { selection: _time, ...times } = { ...started.settings.times, gapPick: 45 };
    const store = new KvStore(':memory:');
    await store.put('game', {
      dataVersion: 8,
      data: {
        ...started,
        settings: { ...started.settings, times },
        table: oldTable,
        undo: [{ move: 'lock-in', player: 'p1', snapshot: { ...started, table: oldTable }, drawn: [] }],
      },
    });

    const game = await createGameDocument(store).get();

    for (const read of [game.table?.turn, game.undo[0].snapshot.table?.turn]) {
      expect(read).toMatchObject({ position: 0, selection: 1, clock: { name: 'selection' } });
      expect(read).not.toHaveProperty('selected');
    }

    expect(game.settings.times.selection).toBe(45);
    expect(game.undo[0].move).toBe('answer');
    store.close();
  });

  it('drops a Selection between two Cards of the same year of an older version, also in the undo steps, and keeps a Confirmed selection there', async () => {
    const started = startedGame();
    const [first] = started.players[0].timeline;
    const players = [{ ...started.players[0], timeline: [first, { ...first, spotifyId: 'same-year' }] }];
    const savedWith = (position: number | null, selection: number) => ({
      ...started,
      players,
      table: { ...started.table!, turn: { ...started.table!.turn, position, selection } },
    });

    const readTurns = async (position: number | null, selection: number) => {
      const saved = savedWith(position, selection);
      const store = new KvStore(':memory:');
      await store.put('game', {
        ...saved,
        undo: [{ move: 'trade', player: null, snapshot: saved, drawn: [] }],
      });
      const { table, undo } = await createGameDocument(store).get();
      store.close();

      return [table, undo[0].snapshot.table].map((read) => ({
        position: read?.turn.position,
        selection: read?.turn.selection,
      }));
    };

    const twice = <T>(turn: T): T[] => [turn, turn];

    expect(await readTurns(null, 1)).toEqual(twice({ position: null, selection: null }));
    expect(await readTurns(null, 2)).toEqual(twice({ position: null, selection: 2 }));
    expect(await readTurns(1, 1)).toEqual(twice({ position: 1, selection: 1 }));
  });

  it('reads a game saved in the middle of a steal window under the old thief names, also in the undo steps', async () => {
    const started = startedGame();
    const clock = { name: 'thiefPick', endsAt: 1_000, leftMs: null, ms: 10_000 };
    const thief = { playerId: 'p2', picking: true };
    const oldTable = { ...started.table!, turn: { ...started.table!.turn, step: 'stealing', thief, clock } };
    const { thiefSelection: _time, ...times } = { ...started.settings.times, thiefPick: 12 };
    const store = new KvStore(':memory:');
    await store.put('game', {
      dataVersion: 9,
      data: {
        ...started,
        settings: { ...started.settings, times },
        table: oldTable,
        undo: [{ move: 'steal', player: 'p2', snapshot: { ...started, table: oldTable }, drawn: [] }],
      },
    });

    const game = await createGameDocument(store).get();

    for (const read of [game.table?.turn, game.undo[0].snapshot.table?.turn]) {
      expect(read).toMatchObject({
        step: 'stealing',
        thief: { playerId: 'p2', selecting: true, selection: null },
        clock: { name: 'thiefSelection' },
      });
    }

    expect(game.settings.times.thiefSelection).toBe(12);
    store.close();
  });
});
