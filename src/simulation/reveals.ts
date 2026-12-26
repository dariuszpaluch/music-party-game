import type { GameState, StealingTurn, Table, Turn } from '../server/game/state';
import { STEAL_COST } from '../shared/game';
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

/** Whether everybody but the active player has a phone: the window ends with its thief (one thief per window). */
export const noOneLeftAfterThief = (state: GameState, turn: Turn): boolean =>
  state.players.every(({ id, phone }) => id === turn.playerId || phone);

/** Whether the player passed, or is outside the tie-break: in a tie-break only the tied leaders may steal. */
export const isCountedAsPassed = ({ tieBreak }: Table, { passed }: StealingTurn, id: string): boolean =>
  passed.includes(id) || (!!tieBreak && !tieBreak.includes(id));

/**
 * Whether the steal window must end now. With no thief: every other player counts as passed or has no token, with or without a
 * phone. With a thief whose time ran out or who is removed: every other player has a phone. A Confirmed selection
 * stays on the TV until the window runs out. A paused game keeps its window.
 */
export const windowMustEnd = ({ phase, table, players }: GameState): boolean => {
  if (phase !== 'playing' || !table || table.paused || table.turn.step !== 'stealing' || table.turn.steals.length) {
    return false;
  }

  const { turn } = table;
  const { playerId: activeId, thief } = turn;
  const others = players.filter(({ id }) => id !== activeId);

  if (!thief) {
    return others.every(({ id, tokens }) => isCountedAsPassed(table, turn, id) || tokens < STEAL_COST);
  }

  const isSelecting = thief.selecting && others.some(({ id }) => id === thief.playerId);

  return !isSelecting && others.every(({ phone }) => phone);
};

/** Early ends of a window by a move that is not a pass or a steal. */
export const earlyEndCounts = { trade: 0, removal: 0, resume: 0 };

/**
 * `then` is the game after the move and before the reveal it may cause, worked out from the rules. Returns whether the
 * window had to end, and throws when `after` does not show that reveal.
 */
export const endsWindowEarly = (then: GameState, after: GameState, by: keyof typeof earlyEndCounts): boolean => {
  if (!windowMustEnd(then)) {
    return false;
  }

  if (after.table?.turn.step !== 'revealed') {
    throw new Error(`nobody can steal after the ${by}, but the turn is ${after.table?.turn.step}`);
  }

  revealGivesCardOnce(then, after);
  earlyEndCounts[by] += 1;

  return true;
};
