import { rm } from 'fs/promises';

import type { GameState } from '../server/game/state';
import { STEAL_COST, TRADE_COST } from '../shared/game';
import { allInvariants } from './allInvariants';
import { fairStep, toPlacing } from './endMoves';
import { startSim, type GameSetup, type Sim } from './harness';
import { pause, resume, toWindow } from './hostMoves';
import { removal } from './playerMoves';
import { earlyEndCounts } from './reveals';
import { pass } from './stealMoves';
import { mayPass } from './stealRules';
import { writeTestCollections } from './testCollections';
import { trade } from './tokenMoves';
import { activeId } from './turnMoves';
import { undoAfter } from './undoMoves';

const MAX_STEPS = 60;
const SEEDS = [1, 2, 3, 4];

const stepOf = ({ table }: GameState) => table?.turn.step;

describe('the end of a steal window that nobody can steal in', () => {
  let collectionsDir: string;
  beforeAll(async () => {
    collectionsDir = await writeTestCollections();
  });
  afterAll(() => rm(collectionsDir, { recursive: true, force: true }));
  beforeEach(() => {
    Object.assign(earlyEndCounts, { trade: 0, removal: 0, resume: 0 });
  });

  const play = async (
    setup: Pick<GameSetup, 'players' | 'phoneless' | 'appSeed'>,
    run: (sim: Sim) => Promise<void>,
  ): Promise<void> => {
    const sim = await startSim(
      { ...setup, target: 10, collections: ['sim-big-1'], stealWindow: true },
      collectionsDir,
      allInvariants,
    );

    try {
      await run(sim);
    } finally {
      await sim.stop();
    }
  };

  const toLastThief = async (sim: Sim): Promise<string> => {
    await toPlacing.run({}, sim);
    await toWindow.run({}, sim);
    await pass(0, true).run({}, sim);
    const state = await sim.game();

    return state.players.find(({ id }) => mayPass(state, id))!.id;
  };

  it.each(SEEDS)('comes with the trade of the last token, and one undo takes both back (deck %i)', (appSeed) =>
    play({ players: 2, phoneless: 0, appSeed }, async (sim) => {
      const mayEndByTrade = (state: GameState): boolean =>
        stepOf(state) === 'placing' &&
        state.players.some(({ id, tokens }) => id !== activeId(state) && tokens - TRADE_COST === STEAL_COST - 1);

      for (let step = 0; step < MAX_STEPS && !mayEndByTrade(await sim.game()); step += 1) {
        await fairStep('first').run({}, sim);
      }

      await toWindow.run({}, sim);
      const open = await sim.game();
      await undoAfter(trade(0, true)).run({}, sim);
      expect({
        ends: earlyEndCounts,
        before: stepOf(open),
        after: stepOf(await sim.game()),
      }).toEqual({
        ends: { trade: 1, removal: 0, resume: 0 },
        before: 'stealing',
        after: 'stealing',
      });
    }),
  );

  it.each(SEEDS)('comes with the removal of the last player who can steal (deck %i)', (appSeed) =>
    play({ players: 3, phoneless: 0, appSeed }, async (sim) => {
      const lastId = await toLastThief(sim);
      await removal('remove(last thief)', () => lastId).run({}, sim);
      expect({
        ends: earlyEndCounts,
        step: stepOf(await sim.game()),
      }).toEqual({
        ends: { trade: 0, removal: 1, resume: 0 },
        step: 'revealed',
      });
    }),
  );

  it.each(SEEDS)('waits for the resume when the host removes that player in a pause (deck %i)', (appSeed) =>
    play({ players: 2, phoneless: 1, appSeed }, async (sim) => {
      await toPlacing.run({}, sim);
      await toWindow.run({}, sim);
      await pause.run({}, sim);
      const { players, table } = await sim.game();

      for (const { id } of players.filter((player) => player.id !== table?.turn.playerId)) {
        await removal('remove(other)', () => id).run({}, sim);
      }

      expect(stepOf(await sim.game())).toBe('stealing');
      await resume.run({}, sim);
      expect({
        ends: earlyEndCounts,
        step: stepOf(await sim.game()),
      }).toEqual({
        ends: { trade: 0, removal: 0, resume: 1 },
        step: 'revealed',
      });
    }),
  );
});
