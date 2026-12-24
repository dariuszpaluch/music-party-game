import { rm } from 'fs/promises';

import { allInvariants } from './allInvariants';
import { startSim } from './harness';
import { windowRemoval } from './playerMoves';
import { windowEnds } from './stealMoves';
import { writeTestCollections } from './testCollections';

describe('the reveal of a window whose thief the host removed', () => {
  let collectionsDir: string;
  beforeAll(async () => {
    collectionsDir = await writeTestCollections();
  });
  afterAll(() => rm(collectionsDir, { recursive: true, force: true }));

  it('drops the card and passes the rule, whatever the cards are', async () => {
    let played = 0;

    for (const appSeed of [1, 2, 3, 4, 5, 6]) {
      const sim = await startSim(
        { players: 3, phoneless: 2, target: 5, collections: ['sim-big-1'], stealWindow: true, appSeed },
        collectionsDir,
        allInvariants,
      );

      try {
        await windowRemoval('thief', 'right').run({}, sim);
        const open = await sim.game();
        const openTurn = open.table?.turn;
        const thiefId = openTurn?.step === 'stealing' ? openTurn.steals[0]?.playerId : undefined;

        if (!thiefId) {
          continue;
        }

        expect(open.players.some(({ id }) => id === thiefId)).toBe(false);
        expect(open.table?.turn.step).toBe('stealing');
        await windowEnds.run({}, sim);
        const end = await sim.game();
        expect(end.table?.turn).toMatchObject({ step: 'revealed', stolenBy: null });
        expect(end.table?.droppedCards.length).toBe((open.table?.droppedCards.length ?? 0) + 1);
        played += 1;
      } finally {
        await sim.stop();
      }
    }

    expect(played).toBeGreaterThan(0);
  });
});
