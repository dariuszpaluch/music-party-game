// The rules for who sits at the table (MPS 07): a player joins during the game, the host removes a player, a phone that
// was removed. The `changes` of the join and remove moves, and the invariants that hold after every move. Written
// here, not taken from the game (`game/lobby.ts`, `game/hostActions.ts`).
import { isDeepStrictEqual } from 'util';

import type { GameState } from '../server/game/state';
import { MAX_TOKENS, PLAYER_COLORS, START_TOKENS, STEAL_COST } from '../shared/game';
import type { Invariant, Sent, Sim } from './harness';
import { tokensOf } from './tokenRules';

/** Cases that the moves of `playerMoves.ts` drive on purpose. The test reads them to check that every case ran. */
export const playerCounts = { refundInWindow: 0, everybodyThenAdd: 0, lateJoinerInOrder: 0 };

/** Sets the counts back to zero. */
export const resetPlayerCounts = (): void => {
  Object.assign(playerCounts, { refundInWindow: 0, everybodyThenAdd: 0, lateJoinerInOrder: 0 });
};

const guestNumbers = new WeakMap<Sim, number>();

/**
 * A name that no player of this game has had (a name must be new, and removed players take theirs away).
 * @param sim - The game.
 */
export const guestName = (sim: Sim): string => {
  const number = (guestNumbers.get(sim) ?? 0) + 1;
  guestNumbers.set(sim, number);
  return `Gość ${number}`;
};

/**
 * Whether a join is accepted: the table has a free colour, and a running game has a card in the deck for the start card
 * (after the end, and in the lobby, the player just waits).
 * @param state - The stored game.
 */
export const mayJoin = (state: GameState): boolean =>
  state.players.length < PLAYER_COLORS.length && (state.phase !== 'playing' || (state.table?.deck.length ?? 0) > 0);

/**
 * A join must seat one new player with the start tokens. In a running game: with the top card of the deck as their
 * only card, waiting for the next round (not in the order yet, and the turn goes on as it was). Before the start or
 * after the end: with no card and no place yet. A join clears the undo steps.
 * @param phone - Whether the player joined with a phone.
 */
export const joinChange =
  (phone: boolean): NonNullable<Sent['changes']> =>
  (before, after) => {
    const added = after.players.filter(({ id }) => !before.players.some((player) => player.id === id));
    if (added.length !== 1) throw new Error(`${added.length} players joined`);
    const [me] = added;
    if (me.phone !== phone) throw new Error(`the new player has phone ${me.phone}, not ${phone}`);
    if (me.tokens !== START_TOKENS) throw new Error(`the new player has ${me.tokens} tokens`);
    if (after.undo.length) throw new Error('the join left undo steps');
    if (
      !isDeepStrictEqual(
        after.players.filter(({ id }) => id !== me.id),
        before.players,
      )
    )
      throw new Error('a join changed another player');
    const { table } = before;
    if (before.phase !== 'playing' || !table) {
      if (me.timeline.length || !isDeepStrictEqual(after.table, before.table))
        throw new Error('a join outside a running game gave a card or changed the table');
      return;
    }
    const now = after.table;
    if (!isDeepStrictEqual(me.timeline, table.deck.slice(0, 1))) throw new Error('the start card is not the top card');
    if (!now || !isDeepStrictEqual(now.deck, table.deck.slice(1)))
      throw new Error('the deck did not lose its top card');
    if (!isDeepStrictEqual(now.order, table.order) || !isDeepStrictEqual(now.pending, [...table.pending, me.id]))
      throw new Error('the new player is not waiting for the next round');
    if (!isDeepStrictEqual(now.turn, table.turn) || now.paused !== table.paused)
      throw new Error('a join changed the turn');
  };

/**
 * The first player of the next turn when the active player goes, from the order: the next one, or after the last one
 * the first of a new round (the waiting players join its end). Not for a tie-break round: who plays there is the game's.
 * @param order - The order before.
 * @param pending - The players who wait for the next round.
 * @param id - The player who goes.
 */
const nextAfter = (order: readonly string[], pending: readonly string[], id: string): string | undefined => {
  const rest = order.filter((other) => other !== id);
  const index = order.indexOf(id);
  return index + 1 < order.length ? order[index + 1] : [...rest, ...pending.filter((other) => other !== id)][0];
};

/**
 * A removal must take one player out and no one else: the seat is remembered with its token, the cards of the player
 * and the card of an open turn go to the discard pile, the challengers who paid for a steal that is not played get their
 * token back (only when the active player goes in the window), the player leaves the order, and the undo steps are
 * gone. When the active player goes, the next one starts with a new card, or nobody is left and the turn waits.
 * @param id - Who goes.
 */
export const removeChange =
  (id: string): NonNullable<Sent['changes']> =>
  (before, after) => {
    const gone = before.players.find((player) => player.id === id);
    if (!gone) throw new Error('simulator: the removed player was not in the game');
    if (after.players.some((player) => player.id === id)) throw new Error('the player is still in the game');
    if (!after.removed.some((seat) => seat.id === id && seat.token === gone.token))
      throw new Error('the seat of the removed player is not remembered');
    if (after.undo.length) throw new Error('the removal left undo steps');
    const { table } = before;
    const turn = table?.turn;
    const wasActive = turn?.playerId === id;
    const open = wasActive && (turn?.step === 'guessing' || turn?.step === 'stealing');
    // A thief who picked or who is picking has paid for a steal that will not be played; one who ran out of time has not
    const paid =
      wasActive && turn?.step === 'stealing'
        ? [...turn.steals.map(({ playerId }) => playerId), ...(turn.thief?.picking ? [turn.thief.playerId] : [])]
        : [];
    for (const other of before.players.filter((player) => player.id !== id)) {
      const want = Math.min(MAX_TOKENS, other.tokens + (paid.includes(other.id) ? STEAL_COST : 0));
      if (tokensOf(after, other.id) !== want)
        throw new Error(`${other.id} has ${tokensOf(after, other.id)} tokens after the removal, not ${want}`);
      const timeline = after.players.find((player) => player.id === other.id)?.timeline;
      if (!isDeepStrictEqual(timeline, other.timeline)) throw new Error(`the cards of ${other.id} changed`);
    }
    if (paid.length) playerCounts.refundInWindow += 1;
    const now = after.table;
    if (!table || !turn || !now) return;
    // The cards of the player (and the open card of their turn) are on the discard pile, after the cards that were there
    const ids = (cards: readonly { trackId: string }[]) => cards.map(({ trackId }) => trackId);
    const discarded = ids([...gone.timeline, ...(open ? [turn.card] : [])]).sort();
    if (!isDeepStrictEqual(ids(now.discard.slice(0, table.discard.length)), ids(table.discard)))
      throw new Error('the discard pile lost cards');
    if (!isDeepStrictEqual(ids(now.discard.slice(table.discard.length)).sort(), discarded))
      throw new Error(`the discard pile got ${ids(now.discard.slice(table.discard.length))}, not ${discarded}`);
    if (after.phase === 'ended') return;
    const rest = table.order.filter((other) => other !== id);
    const waiting = table.pending.filter((other) => other !== id);
    if (!wasActive) {
      if (!isDeepStrictEqual(now.turn, turn) || now.paused !== table.paused || now.deck.length !== table.deck.length)
        throw new Error('the removal of another player changed the turn or the deck');
      if (!isDeepStrictEqual(now.order, rest) || !isDeepStrictEqual(now.pending, waiting))
        throw new Error('the order is wrong after the removal');
      return;
    }
    if (!rest.length && !waiting.length) {
      if (now.order.length || now.turn.step !== 'revealed' || now.turn.outcome !== 'ended')
        throw new Error('nobody is left, but the turn does not wait');
      return;
    }
    const first = nextAfter(table.order, table.pending, id);
    if (now.turn.step !== 'guessing' || now.paused || now.turn.card.trackId !== table.deck[0]?.trackId)
      throw new Error(`the next turn is ${now.turn.step} with ${now.turn.card.trackId}, not a new card to guess`);
    if (!table.tieBreak && !now.tieBreak && now.turn.playerId !== first)
      throw new Error(`the next player is ${now.turn.playerId}, not ${first}`);
    if (!now.order.includes(now.turn.playerId)) throw new Error('the active player is not in the order');
  };

/**
 * The people at the table are consistent: the removed seats are not players; in a running game every player is in the
 * order or waits for the next round, never both; the turn belongs to the player of the order at the pointer, except
 * after the last player went (an empty order and an `ended` turn: the game waits for a new player); a new round puts the
 * waiting players at the end of the order.
 */
export const seatingRules: Invariant = ({ phase, table, players, removed }, sim, before) => {
  const ids = players.map(({ id }) => id);
  if (removed.some(({ id }) => ids.includes(id))) throw new Error('a removed player is still a player');
  if (new Set(ids).size !== ids.length) throw new Error('a player is twice at the table');
  if (phase !== 'playing' || !table) return;
  const placed = [...table.order, ...table.pending];
  if (placed.length !== ids.length || new Set(placed).size !== ids.length || ids.some((id) => !placed.includes(id)))
    throw new Error(`the order ${table.order} and the waiting ${table.pending} are not the players ${ids}`);
  const { turn } = table;
  if ((table.order.length === 0) !== (turn.outcome === 'ended'))
    throw new Error(`the order has ${table.order.length} players, but the turn outcome is ${turn.outcome}`);
  if (!table.order.length) return;
  if (table.order[table.turnIndex] !== turn.playerId)
    throw new Error(`the turn of ${turn.playerId}, but the pointer is on ${table.order[table.turnIndex]}`);
  const was = before?.phase === 'playing' ? before.table : null;
  if (!was || sim.lastMove === 'undo' || table.round !== was.round + 1) return;
  const want = [...was.order, ...was.pending].filter((id) => ids.includes(id));
  if (!isDeepStrictEqual(table.order, want) || table.pending.length)
    throw new Error(`a new round starts with the order ${table.order} (waiting ${table.pending}), not ${want}`);
  if (was.pending.some((id) => ids.includes(id))) playerCounts.lateJoinerInOrder += 1;
};

/** The removed phones that were already asked, per game: a phone is asked once after its removal. */
const askedRemoved = new WeakMap<Sim, Set<string>>();

/**
 * A phone of a removed player is told it was removed, on its view. Each removed phone is read once, at the first full
 * check after its removal.
 */
export const removedPhonesKnow: Invariant = async (state, sim, _before, quick) => {
  if (quick) return;
  const asked = askedRemoved.get(sim) ?? new Set<string>();
  askedRemoved.set(sim, asked);
  // A token that is no longer removed (a new game) is asked again if it is removed again
  for (const token of asked) if (!state.removed.some((seat) => seat.token === token)) asked.delete(token);
  for (const { playerId, token } of sim.seats) {
    if (state.players.some(({ id }) => id === playerId) || !state.removed.some((seat) => seat.token === token))
      continue;
    if (asked.has(token)) continue;
    asked.add(token);
    const view = await sim.read('/player/view', token);
    if (view !== JSON.stringify({ removed: true })) throw new Error(`the phone of ${playerId} was not told: ${view}`);
  }
};
