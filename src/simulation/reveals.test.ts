import { rm } from 'fs/promises';

import { allInvariants } from './allInvariants';
import { startSim, writeTestDecks } from './harness';
import { windowRemoval } from './playerMoves';
import { windowEnds } from './stealMoves';

describe('the reveal of a window whose thief the host removed', () => {
  let decksDir: string;
  beforeAll(async () => {
    decksDir = await writeTestDecks();
  });
  afterAll(() => rm(decksDir, { recursive: true, force: true }));

  it('discards the card and passes the rule, whatever the cards are', async () => {
    let played = 0;

    for (const appSeed of [1, 2, 3, 4, 5, 6]) {
      const sim = await startSim(
        { players: 3, phoneless: 2, target: 5, editions: ['aaae0008'], stealWindow: true, appSeed },
        decksDir,
        allInvariants,
      );

      try {
        await windowRemoval('thief', 'right').run({}, sim);
        const open = await sim.game();
        const thiefId = open.table?.turn.steals[0]?.playerId;

        if (!thiefId) {
          continue;
        }

        expect(open.players.some(({ id }) => id === thiefId)).toBe(false);
        expect(open.table?.turn.step).toBe('stealing');
        await windowEnds.run({}, sim);
        const end = await sim.game();
        expect(end.table?.turn.step).toBe('revealed');
        expect(end.table?.turn.stolenBy).toBeNull();
        expect(end.table?.discard.length).toBe((open.table?.discard.length ?? 0) + 1);
        played += 1;
      } finally {
        await sim.stop();
      }
    }

    expect(played).toBeGreaterThan(0);
  });
});
