// The token rule of a verdict: the active player gets a token for a given verdict only below `MAX_TOKENS`. A verdict
// is set in two ways (the app accepts a typed answer at the reveal, or the host presses "+1 żeton"); this rule watches
// both, by comparing the game after each move with the game after the move before.
import type { GameState } from '../server/game/state';
import { MAX_TOKENS } from '../shared/game';
import type { Invariant, Sim } from './harness';

/** How often a verdict was `given` to a player who already had `MAX_TOKENS` tokens (it gave no token). The test reads it. */
export const capCounts = { given: 0 };

const previous = new WeakMap<Sim, GameState>();

/**
 * The tokens of a player.
 * @param state - The stored game.
 * @param playerId - Who.
 */
const tokensOf = (state: GameState, playerId: string): number =>
  state.players.find(({ id }) => id === playerId)?.tokens ?? NaN;

/** When a verdict gets set, the active player has one token more, but never above the max; nobody else pays or gets one. */
export const verdictRespectsCap: Invariant = (state, sim) => {
  const before = previous.get(sim);
  previous.set(sim, state);
  const [was, now] = [before?.table?.turn, state.table?.turn];
  if (!before || !was || !now?.answer || was.card.trackId !== now.card.trackId) return;
  // Settled by this move: the answer had no verdict (or no answer yet) and has one now
  if (now.answer.verdict === 'pending' || (was.answer && was.answer.verdict !== 'pending')) return;
  const given = now.answer.verdict === 'given';
  const granted = given && tokensOf(before, now.playerId) < MAX_TOKENS;
  if (given && !granted) capCounts.given += 1;
  if (now.answer.tokenGranted !== granted)
    throw new Error(`tokenGranted is ${now.answer.tokenGranted}, not ${granted}`);
  for (const { id } of before.players) {
    const want = tokensOf(before, id) + (granted && id === now.playerId ? 1 : 0);
    if (tokensOf(state, id) !== want)
      throw new Error(`${id} has ${tokensOf(state, id)} tokens after the verdict, not ${want}`);
  }
};
