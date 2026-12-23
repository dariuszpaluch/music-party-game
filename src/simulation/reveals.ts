import type { GameState, Turn } from '../server/game/state';
import { tokensOf } from './tokenRules';
import { activeTimeline } from './turnMoves';

export const fits = (timeline: readonly { year: number }[], position: number, year: number): boolean =>
  timeline.slice(0, position).every((card) => card.year <= year) &&
  timeline.slice(position).every((card) => card.year >= year);

export const revealCounts = { active: 0, thief: 0, dropped: 0, wrongThief: 0 };

const revealKindOf = (activeRight: boolean, thiefRight: boolean): 'active' | 'thief' | 'dropped' => {
  if (activeRight) {
    return 'active';
  }

  return thiefRight ? 'thief' : 'dropped';
};

/**
 * The card goes to the active player when their position is right, else to the thief when their position is right and the thief
 * is still at the table, else it is a Dropped card. Never to two of them.
 */
export const revealGivesCardOnce = (before: GameState, after: GameState): void => {
  const turn = before.table?.turn;
  const next = after.table;

  if (turn?.step !== 'stealing' || !next) {
    throw new Error('the reveal did not come after a steal window');
  }

  const { turn: revealed } = next;

  if (revealed.step !== 'revealed' || revealed.position === null) {
    throw new Error(`the turn is ${revealed.step} with position ${revealed.position}, not revealed with an answer`);
  }

  const timeline = activeTimeline(before);
  const confirmed = turn.steals.find(({ playerId }) => before.players.some(({ id }) => id === playerId));
  const activeRight = fits(timeline, turn.position, turn.card.year);
  const thiefRight = !activeRight && !!confirmed && fits(timeline, confirmed.position, turn.card.year);
  const thiefId = thiefRight ? confirmed.playerId : null;
  const receiver = activeRight ? turn.playerId : thiefId;
  const lengthOf = (state: GameState, id: string) => state.players.find((player) => player.id === id)?.timeline.length;

  for (const { id, timeline: cards } of before.players) {
    const gained = (lengthOf(after, id) ?? NaN) - cards.length;

    if (gained !== (id === receiver ? 1 : 0)) {
      throw new Error(`${id} gained ${gained} cards, receiver is ${receiver}`);
    }

    if (tokensOf(after, id) < tokensOf(before, id)) {
      throw new Error(`${id} lost a token at the reveal`);
    }
  }

  const dropped = next.droppedCards.length - (before.table?.droppedCards.length ?? 0);

  if (dropped !== (receiver ? 0 : 1)) {
    throw new Error(`${dropped} cards dropped, receiver is ${receiver}`);
  }

  const placed = after.players
    .find(({ id }) => id === receiver)
    ?.timeline.some((card) => card.spotifyId === turn.card.spotifyId);

  if (receiver && !placed) {
    throw new Error(`the card is not on the timeline of ${receiver}`);
  }

  if (!activeRight && confirmed && !thiefRight) {
    revealCounts.wrongThief += 1;
  }

  revealCounts[revealKindOf(activeRight, thiefRight)] += 1;
  const stolenBy = thiefRight ? confirmed.playerId : null;

  if (revealed.stolenBy !== stolenBy) {
    throw new Error(`stolenBy is ${revealed.stolenBy}, not ${stolenBy}`);
  }

  if (revealed.outcome !== (activeRight ? 'right' : 'wrong')) {
    throw new Error(`outcome is ${revealed.outcome}`);
  }
};

/**
 * Whether the thief of `turn` was the last one who could steal (one thief per window). A Phoneless player keeps the
 * window open for its full time.
 */
export const noOneLeftAfterThief = (state: GameState, turn: Turn): boolean =>
  state.players.every(({ id, phone }) => id === turn.playerId || phone);
