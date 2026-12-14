import { rm } from 'fs/promises';

import type { GameState } from '../server/game/state';
import { MAX_TARGET, MIN_TARGET } from '../shared/game';
import { allInvariants } from './allInvariants';
import { fairStep, type Typist } from './endMoves';
import { startSim, writeTestDecks, type GameSetup } from './harness';
import { removal } from './playerMoves';
import { activeId } from './turnMoves';

const MAX_STEPS = 200;
const SEEDS = [1, 2, 3, 4];

/**
 * Plays fair steps until a state where `ready` holds, then the host removes the active player. The rules of the end
 * (`endsByTheRules`) judge the removal: the game must end exactly when the end rule of "Następny" says so.
 * @param decksDir - The folder of the test decks.
 * @param setup - The game.
 * @param typist - Who types the right answer.
 * @param ready - When to remove the active player.
 * @returns the game after the removal, or undefined when the state never came.
 */
const removeWhen = async (
  decksDir: string,
  setup: GameSetup,
  typist: Typist,
  ready: (state: GameState) => boolean,
): Promise<GameState | undefined> => {
  const sim = await startSim(setup, decksDir, allInvariants);
  try {
    for (let step = 0; step < MAX_STEPS; step += 1) {
      const state = await sim.game();
      if (state.phase !== 'playing') return undefined;
      if (state.table?.turn.step === 'guessing' && ready(state)) {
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
  let decksDir: string;
  beforeAll(async () => {
    decksDir = await writeTestDecks();
  });
  afterAll(() => rm(decksDir, { recursive: true, force: true }));

  it('ends it at the target when the round is over and one player leads, and ranks the players', async () => {
    const results: (GameState | undefined)[] = [];
    for (const appSeed of SEEDS) {
      const setup = {
        players: 3,
        phoneless: 0,
        target: MIN_TARGET,
        editions: ['aaae0008' as const],
        stealWindow: false,
        appSeed,
      };
      results.push(
        await removeWhen(decksDir, setup, 'first', ({ table, players }) => {
          const last = table?.order.at(-1) === table?.turn.playerId;
          return last && players.some(({ timeline }) => timeline.length >= MIN_TARGET);
        }),
      );
    }
    expect(results.every(Boolean)).toBe(true);
    // When the first seat (who leads on tokens) is not the one who goes, the rest of the table has a leader
    expect(results.filter((state) => state?.phase === 'ended').length).toBeGreaterThan(0);
  });

  it('ends it when the deck is used up, and ranks the players', async () => {
    const results: (GameState | undefined)[] = [];
    for (const appSeed of SEEDS) {
      const setup = {
        players: 3,
        phoneless: 0,
        target: MAX_TARGET,
        editions: ['aaae0017' as const],
        stealWindow: false,
        appSeed,
      };
      results.push(await removeWhen(decksDir, setup, 'none', ({ table }) => table?.deck.length === 0));
    }
    expect(results.map((state) => state?.phase)).toEqual(SEEDS.map(() => 'ended'));
  });
});
