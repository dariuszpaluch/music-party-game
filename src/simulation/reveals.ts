// The rule of a reveal after a steal window: who gets the card. Written here, not taken from the game (the rule must
// not be checked with itself); the moves of the window and of the end of a turn use it as the `changes` of a reveal.
import type { GameState, Turn } from '../server/game/state';
import { STEAL_COST } from '../shared/game';
import { tokensOf } from './tokenRules';
import { activeTimeline } from './turnMoves';

/**
 * Whether a card of this year fits a gap of a timeline: no card before the gap is younger, none after it is older.
 * Written again here, not taken from the game: the rule must not be checked with itself.
 * @param timeline - The cards.
 * @param gap - The gap.
 * @param year - The year of the card.
 */
export const fits = (timeline: readonly { year: number }[], gap: number, year: number): boolean =>
  timeline.slice(0, gap).every((card) => card.year <= year) && timeline.slice(gap).every((card) => card.year >= year);

/** Who got the card at the reveals after a steal window (`wrongThief`: a thief picked a wrong gap and got nothing). The test reads it to check that every case ran. */
export const revealCounts = { active: 0, thief: 0, discard: 0, wrongThief: 0 };

/**
 * What the reveal after a steal window must do with the card, as the game rules say: the active player when their gap is
 * right, else the thief when their gap is right and the thief is still at the table (the host may have removed them),
 * else the discard pile; never two of them.
 * @param before - The game in the steal window.
 * @param after - The game after the reveal.
 */
export const revealGivesCardOnce = (before: GameState, after: GameState): void => {
  const turn = before.table?.turn;
  const next = after.table;
  if (!turn || !next || turn.gap === null) throw new Error('the window had no locked gap');
  const timeline = activeTimeline(before);
  const pick = turn.steals.find(({ playerId }) => before.players.some(({ id }) => id === playerId));
  const activeRight = fits(timeline, turn.gap, turn.card.year);
  const thiefRight = !activeRight && !!pick && fits(timeline, pick.gap, turn.card.year);
  const receiver = activeRight ? turn.playerId : thiefRight ? pick.playerId : null;
  const lengthOf = (state: GameState, id: string) => state.players.find((player) => player.id === id)?.timeline.length;
  for (const { id, timeline: cards } of before.players) {
    const gained = (lengthOf(after, id) ?? NaN) - cards.length;
    if (gained !== (id === receiver ? 1 : 0)) throw new Error(`${id} gained ${gained} cards, receiver is ${receiver}`);
    // A token is only paid at "Kradnę!": the reveal never takes one
    if (tokensOf(after, id) < tokensOf(before, id)) throw new Error(`${id} lost a token at the reveal`);
  }
  const discarded = next.discard.length - (before.table?.discard.length ?? 0);
  if (discarded !== (receiver ? 0 : 1)) throw new Error(`${discarded} cards discarded, receiver is ${receiver}`);
  const placed = after.players
    .find(({ id }) => id === receiver)
    ?.timeline.some((card) => card.trackId === turn.card.trackId);
  if (receiver && !placed) throw new Error(`the card is not on the timeline of ${receiver}`);
  if (!activeRight && pick && !thiefRight) revealCounts.wrongThief += 1;
  revealCounts[activeRight ? 'active' : thiefRight ? 'thief' : 'discard'] += 1;
  const stolenBy = thiefRight ? pick.playerId : null;
  if (next.turn.stolenBy !== stolenBy) throw new Error(`stolenBy is ${next.turn.stolenBy}, not ${stolenBy}`);
  if (next.turn.outcome !== (activeRight ? 'right' : 'wrong')) throw new Error(`outcome is ${next.turn.outcome}`);
};

/**
 * Whether nobody can steal any more once the thief of `turn` is done (picked or timed out): every other player passed,
 * is the thief or has no token, and every other player has a phone. With a seat without a phone the window runs its
 * full time.
 * @param state - The stored game, with the thief still picking.
 * @param turn - The turn of the window.
 */
export const noOneLeftAfterThief = (state: GameState, turn: Turn): boolean =>
  state.players.every(
    ({ id, phone }) =>
      id === turn.playerId ||
      (phone && (turn.passed.includes(id) || turn.thief?.playerId === id || tokensOf(state, id) < STEAL_COST)),
  );
