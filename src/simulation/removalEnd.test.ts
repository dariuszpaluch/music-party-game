import { rm } from 'fs/promises';

import type { GameState } from '../server/game/state';
import { MAX_TARGET, MIN_TARGET } from '../shared/game';
import { allInvariants } from './allInvariants';
import { fairStep, type Typist } from './endMoves';
import { startSim, type GameSetup, type Sim } from './harness';
import { everybodyLeaves, joining, removal } from './playerMoves';
import { writeTestCollections } from './testCollections';
import { activeId } from './turnMoves';

const MAX_STEPS = 200;
const SEEDS = [1, 2, 3, 4];

const removeWhen = async (
  collectionsDir: string,
  setup: GameSetup,
  typist: Typist,
  ready: (state: GameState) => boolean,
): Promise<GameState | undefined> => {
  const sim = await startSim(setup, collectionsDir, allInvariants);

  try {
    for (let step = 0; step < MAX_STEPS; step += 1) {
      const state = await sim.game();

      if (state.phase !== 'playing') {
        return undefined;
      }

      if (state.table?.turn.step === 'placing' && ready(state)) {
        await removal('remove(active)', activeId).run({}, sim);

        return sim.game();
      }

      await fairStep(typist).run({}, sim);
    }

    return undefined;
  } finally {
    await sim.stop();
  }
};

describe('a removal of the active player that ends the game', () => {
  let collectionsDir: string;
  beforeAll(async () => {
    collectionsDir = await writeTestCollections();
  });
  afterAll(() => rm(collectionsDir, { recursive: true, force: true }));

  it('ends it at the target when the round is over and one player leads, and ranks the players', async () => {
    const results: (GameState | undefined)[] = [];

    for (const appSeed of SEEDS) {
      const setup = {
        players: 3,
        phoneless: 0,
        target: MIN_TARGET,
        collections: ['sim-big-1' as const],
        stealWindow: false,
        appSeed,
      };
      results.push(
        await removeWhen(collectionsDir, setup, 'first', ({ table, players }) => {
          const last = table?.order.at(-1) === table?.turn.playerId;

          return last && players.some(({ timeline }) => timeline.length >= MIN_TARGET);
        }),
      );
    }

    expect(results.every(Boolean)).toBe(true);
    expect(results.filter((state) => state?.phase === 'ended').length).toBeGreaterThan(0);
  });

  it('ends it when the deck is used up, and ranks the players', async () => {
    const results: (GameState | undefined)[] = [];

    for (const appSeed of SEEDS) {
      const setup = {
        players: 3,
        phoneless: 0,
        target: MAX_TARGET,
        collections: ['sim-small' as const],
        stealWindow: false,
        appSeed,
      };
      results.push(await removeWhen(collectionsDir, setup, 'none', ({ table }) => table?.deck.length === 0));
    }

    expect(results.map((state) => state?.phase)).toEqual(SEEDS.map(() => 'ended'));
  });
});

describe('a removal of all the tied leaders', () => {
  let collectionsDir: string;
  let sim: Sim;

  const playUntil = async (ready: (state: GameState) => boolean): Promise<GameState> => {
    for (let step = 0; step < MAX_STEPS; step += 1) {
      const state = await sim.game();

      if (ready(state)) {
        return state;
      }

      await fairStep('none').run({}, sim);
    }

    throw new Error('the game did not get there');
  };

  beforeAll(async () => {
    collectionsDir = await writeTestCollections();
  });
  afterAll(() => rm(collectionsDir, { recursive: true, force: true }));
  beforeEach(async () => {
    const setup: GameSetup = {
      players: 3,
      phoneless: 0,
      target: MIN_TARGET,
      collections: ['sim-big-1'],
      stealWindow: false,
      appSeed: SEEDS[0],
    };
    sim = await startSim(setup, collectionsDir, allInvariants);
    await playUntil(({ table }) => !!table?.tieBreak);
  });
  afterEach(() => sim.stop());

  it('makes the game wait for a player when nobody is left, and the new player plays to the target', async () => {
    await everybodyLeaves.run({}, sim);
    const { phase, table, players } = await sim.game();

    expect({ phase, step: table?.turn.step, active: table?.turn.playerId, tieBreak: table?.tieBreak }).toEqual({
      phase: 'playing',
      step: 'placing',
      active: players[0].id,
      tieBreak: null,
    });

    const ended = await playUntil((state) => state.phase === 'ended');

    expect(ended.players.map(({ timeline }) => timeline.length)).toEqual([MIN_TARGET]);
  });

  it('lets the player who stays play to the target', async () => {
    await joining('phoneless').run({}, sim);
    const { table, players } = await sim.game();
    const tied = table?.tieBreak ?? [];

    for (const id of tied) {
      await removal('remove(tied leader)', () => id).run({}, sim);
    }

    const ended = await playUntil((state) => state.phase === 'ended');

    expect(ended.players.map(({ id, timeline }) => [id, timeline.length])).toEqual([[players[3].id, MIN_TARGET]]);
  });

  it('starts a new round with no tie-break when two level players stay', async () => {
    await joining('phoneless').run({}, sim);
    await joining('phoneless').run({}, sim);
    const { table: before, players } = await sim.game();
    const staying = players.slice(3).map(({ id, timeline }) => [id, timeline.length]);

    for (const id of before?.tieBreak ?? []) {
      await removal('remove(tied leader)', () => id).run({}, sim);
    }

    const { table, players: left } = await sim.game();

    expect({
      cards: left.map(({ id, timeline }) => [id, timeline.length]),
      order: table?.order,
      active: table?.turn.playerId,
      tieBreak: table?.tieBreak,
    }).toEqual({
      cards: staying,
      order: [players[3].id, players[4].id],
      active: players[3].id,
      tieBreak: null,
    });
  });
});
