import { rm } from 'fs/promises';

import type { GameState } from '../server/game/state';
import { allInvariants } from './allInvariants';
import { fairStep, toPlacing } from './endMoves';
import { move, startSim, type Sent } from './harness';
import { claim, thiefConfirmsSelection, wrongAnswer } from './stealMoves';
import { thiefIdOf, thiefOf } from './stealRules';
import { writeTestCollections } from './testCollections';
import { activeTimeline, isBetweenEqualYears, sendAs, sendPosition, type PositionAction } from './turnMoves';

const MAX_STEPS = 200;

const betweenEqualYears = (state: GameState): number => {
  const timeline = activeTimeline(state);

  return timeline.findIndex((_, position) => isBetweenEqualYears(timeline, position));
};

const refusedAction = (action: PositionAction) =>
  move(`${action}(between equal years)`, async (sim, state) => {
    const res = await sendPosition(sim, state, action, { position: betweenEqualYears(state) });

    return { res, expect: 'refused' } satisfies Sent;
  });

const refusedThief = (route: 'selectSteal' | 'steal') =>
  move(`${route}(between equal years)`, async (sim, state) => {
    const thiefId = thiefIdOf(state) ?? '';
    const res = await sendAs(sim, state, thiefId, route, { position: betweenEqualYears(state) });

    return { res, expect: 'refused' } satisfies Sent;
  });

describe('a Timeline with two Cards of the same year', () => {
  let collectionsDir: string;
  beforeAll(async () => {
    collectionsDir = await writeTestCollections();
  });
  afterAll(() => rm(collectionsDir, { recursive: true, force: true }));

  it.each([
    {
      who: 'phones',
      players: 2,
      phoneless: 0,
      actions: ['select', 'confirm'] as const,
      thiefRoutes: ['selectSteal', 'steal'] as const,
    },
    { who: 'the host', players: 0, phoneless: 2, actions: ['confirm'] as const, thiefRoutes: ['steal'] as const },
  ])(
    'has no Position between them for $who, and a Steal around them goes on',
    async ({ actions, thiefRoutes, ...setup }) => {
      const sim = await startSim(
        { ...setup, target: 20, collections: ['sim-big-1'], stealWindow: true, appSeed: 1 },
        collectionsDir,
        allInvariants,
      );

      try {
        for (let step = 0; step < MAX_STEPS && betweenEqualYears(await sim.game()) < 0; step += 1) {
          await fairStep('none', true).run({}, sim);
          await toPlacing.run({}, sim);
        }

        expect(betweenEqualYears(await sim.game())).toBeGreaterThan(0);

        for (const action of actions) {
          await refusedAction(action).run({}, sim);
        }

        await wrongAnswer(1).run({}, sim);
        await claim(0, true).run({}, sim);

        for (const route of thiefRoutes) {
          await refusedThief(route).run({}, sim);
        }

        const thief = thiefOf(await sim.game());
        expect(thief?.selecting).toBe(true);
        await thiefConfirmsSelection(true).run({}, sim);
        expect((await sim.game()).table?.turn).toMatchObject({ steals: [{ playerId: thief?.playerId }] });
      } finally {
        await sim.stop();
      }
    },
  );
});
