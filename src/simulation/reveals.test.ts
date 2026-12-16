import { rm } from "fs/promises";

import { allInvariants } from "./allInvariants";
import { startSim, writeTestDecks } from "./harness";
import { windowRemoval } from "./playerMoves";
import { windowEnds } from "./stealMoves";

/**
 * The window of a steal where the thief picks a right gap and the host removes the thief before the window ends: the game
 * gives the card to nobody (the thief is no player any more), and the rule of the reveal must say the same.
 */
describe("the reveal of a window whose thief the host removed", () => {
  let decksDir: string;
  beforeAll(async () => {
    decksDir = await writeTestDecks();
  });
  afterAll(() => rm(decksDir, { recursive: true, force: true }));

  it("discards the card and passes the rule, whatever the cards are", async () => {
    let played = 0;
    for (const appSeed of [1, 2, 3, 4, 5, 6]) {
      // Two seats without a phone: one may be the active player, and the other keeps the window open after the pick
      const sim = await startSim(
        {
          players: 3,
          phoneless: 2,
          target: 5,
          editions: ["aaae0008"],
          stealWindow: true,
          appSeed,
        },
        decksDir,
        allInvariants,
      );
      try {
        await windowRemoval("thief", "right").run({}, sim);
        const open = await sim.game();
        const thiefId = open.table?.turn.steals[0]?.playerId;
        // Some first cards fit every gap: no wrong lock-in is possible there, and the case does not start
        if (!thiefId) continue;
        expect(open.players.some(({ id }) => id === thiefId)).toBe(false);
        expect(open.table?.turn.step).toBe("stealing");
        await windowEnds.run({}, sim);
        const end = await sim.game();
        expect(end.table?.turn.step).toBe("revealed");
        expect(end.table?.turn.stolenBy).toBeNull();
        expect(end.table?.discard.length).toBe(
          (open.table?.discard.length ?? 0) + 1,
        );
        played += 1;
      } finally {
        await sim.stop();
      }
    }
    expect(played).toBeGreaterThan(0);
  });
});
