import { isDeepStrictEqual } from 'util';

import type { GameState } from '../server/game/state';
import { MAX_TOKENS, PLAYER_COLORS, START_TOKENS, STEAL_COST } from '../shared/game';
import { queueIds, type Invariant, type Sent, type Sim } from './harness';
import { tokensOf } from './tokenRules';

export const playerCounts = { refundInWindow: 0, everybodyThenAdd: 0, turnSkipPlayerInOrder: 0 };

export const resetPlayerCounts = (): void => {
  Object.assign(playerCounts, { refundInWindow: 0, everybodyThenAdd: 0, turnSkipPlayerInOrder: 0 });
};

const guestNumbers = new WeakMap<Sim, number>();

/** Removed players take their names away, so a name is new for the whole game. */
export const guestName = (sim: Sim): string => {
  const number = (guestNumbers.get(sim) ?? 0) + 1;
  guestNumbers.set(sim, number);

  return `Gość ${number}`;
};

/** A running game needs a card in the deck for the start card. After the end and in the lobby the player just waits. */
export const mayJoin = (state: GameState): boolean =>
  state.players.length < PLAYER_COLORS.length && (state.phase !== 'playing' || (state.table?.deck.length ?? 0) > 0);

/**
 * A join must add one new player with the start tokens. In a running game: with the top card of the deck as their
 * only card, waiting for the next round (not in the order yet, and the turn goes on as it was). Before the start or
 * after the end: with no card and no place yet. A join clears the undo steps.
 */
export const joinChange =
  (phone: boolean): NonNullable<Sent['changes']> =>
  (before, after) => {
    const added = after.players.filter(({ id }) => !before.players.some((player) => player.id === id));

    if (added.length !== 1) {
      throw new Error(`${added.length} players joined`);
    }

    const [me] = added;

    if (me.phone !== phone) {
      throw new Error(`the new player has phone ${me.phone}, not ${phone}`);
    }

    if (me.tokens !== START_TOKENS) {
      throw new Error(`the new player has ${me.tokens} tokens`);
    }

    if (after.undo.length) {
      throw new Error('the join left undo steps');
    }

    if (
      !isDeepStrictEqual(
        after.players.filter(({ id }) => id !== me.id),
        before.players,
      )
    ) {
      throw new Error('a join changed another player');
    }

    const { table } = before;

    if (before.phase !== 'playing' || !table) {
      if (me.timeline.length || !isDeepStrictEqual(after.table, before.table)) {
        throw new Error('a join outside a running game gave a card or changed the table');
      }

      return;
    }

    const now = after.table;

    if (!isDeepStrictEqual(me.timeline, table.deck.slice(0, 1))) {
      throw new Error('the start card is not the top card');
    }

    if (!now || !isDeepStrictEqual(queueIds(now), queueIds(table).slice(1))) {
      throw new Error('the deck did not lose its top card');
    }

    if (!isDeepStrictEqual(now.order, table.order) || !isDeepStrictEqual(now.turnSkip, [...table.turnSkip, me.id])) {
      throw new Error('the new player is not waiting for the next round');
    }

    if (!isDeepStrictEqual(now.turn, table.turn) || now.paused !== table.paused) {
      throw new Error('a join changed the turn');
    }
  };

const nextAfterOutsideTieBreak = (
  order: readonly string[],
  turnSkip: readonly string[],
  id: string,
): string | undefined => {
  const rest = order.filter((other) => other !== id);
  const index = order.indexOf(id);

  return index + 1 < order.length ? order[index + 1] : [...rest, ...turnSkip.filter((other) => other !== id)][0];
};

/**
 * A removal must take one player out and no one else: the removed player is remembered with the Player key, the cards of the player
 * and the card of an open turn are dropped, the thieves who paid for a steal that is not played get their
 * token back (only when the active player goes in the window), the player leaves the order, and the undo steps are
 * gone. When the active player goes, the next one starts with a new card, or nobody is left and the turn waits.
 */
export const removeChange =
  (id: string): NonNullable<Sent['changes']> =>
  (before, after) => {
    const gone = before.players.find((player) => player.id === id);

    if (!gone) {
      throw new Error('simulator: the removed player was not in the game');
    }

    if (after.players.some((player) => player.id === id)) {
      throw new Error('the player is still in the game');
    }

    if (!after.removed.some((removed) => removed.id === id && removed.playerKey === gone.playerKey)) {
      throw new Error('the removed player is not remembered');
    }

    if (after.undo.length) {
      throw new Error('the removal left undo steps');
    }

    const { table } = before;
    const turn = table?.turn;
    const wasActive = turn?.playerId === id;
    const open = wasActive && (turn?.step === 'placing' || turn?.step === 'stealing');
    const paidForUnplayedSteal =
      wasActive && turn?.step === 'stealing'
        ? [...turn.steals.map(({ playerId }) => playerId), ...(turn.thief?.selecting ? [turn.thief.playerId] : [])]
        : [];

    for (const other of before.players.filter((player) => player.id !== id)) {
      const want = Math.min(MAX_TOKENS, other.tokens + (paidForUnplayedSteal.includes(other.id) ? STEAL_COST : 0));

      if (tokensOf(after, other.id) !== want) {
        throw new Error(`${other.id} has ${tokensOf(after, other.id)} tokens after the removal, not ${want}`);
      }

      const timeline = after.players.find((player) => player.id === other.id)?.timeline;

      if (!isDeepStrictEqual(timeline, other.timeline)) {
        throw new Error(`the cards of ${other.id} changed`);
      }
    }

    if (paidForUnplayedSteal.length) {
      playerCounts.refundInWindow += 1;
    }

    const now = after.table;

    if (!table || !turn || !now) {
      return;
    }

    const ids = (cards: readonly { spotifyId: string }[]) => cards.map(({ spotifyId }) => spotifyId);
    const dropped = ids([...gone.timeline, ...(open ? [turn.card] : [])]).sort();

    if (!isDeepStrictEqual(ids(now.droppedCards.slice(0, table.droppedCards.length)), ids(table.droppedCards))) {
      throw new Error('Dropped cards were lost');
    }

    if (!isDeepStrictEqual(ids(now.droppedCards.slice(table.droppedCards.length)).sort(), dropped)) {
      throw new Error(
        `the new Dropped cards are ${ids(now.droppedCards.slice(table.droppedCards.length))}, not ${dropped}`,
      );
    }

    if (after.phase === 'ended') {
      return;
    }

    const rest = table.order.filter((other) => other !== id);
    const waiting = table.turnSkip.filter((other) => other !== id);
    const tiedLeft = (table.tieBreak ?? []).filter((other) => other !== id);

    if (now.round === table.round && !isDeepStrictEqual(now.tieBreak, tiedLeft.length ? tiedLeft : null)) {
      throw new Error(`the tie-break is ${JSON.stringify(now.tieBreak)} after the removal, not of ${tiedLeft}`);
    }

    if (!wasActive) {
      if (
        !isDeepStrictEqual(now.turn, turn) ||
        now.paused !== table.paused ||
        queueIds(now).length !== queueIds(table).length
      ) {
        throw new Error('the removal of another player changed the turn or the deck');
      }

      if (!isDeepStrictEqual(now.order, rest) || !isDeepStrictEqual(now.turnSkip, waiting)) {
        throw new Error('the order is wrong after the removal');
      }

      return;
    }

    if (!rest.length && !waiting.length) {
      if (now.order.length || now.turn.step !== 'revealed' || now.turn.outcome !== 'ended') {
        throw new Error('nobody is left, but the turn does not wait');
      }

      return;
    }

    const first = nextAfterOutsideTieBreak(table.order, table.turnSkip, id);

    if (now.turn.step !== 'placing' || now.paused || now.turn.card.spotifyId !== table.deck[0]?.spotifyId) {
      throw new Error(`the next turn is ${now.turn.step} with ${now.turn.card.spotifyId}, not a new card to place`);
    }

    if (!tiedLeft.length && !now.tieBreak && now.turn.playerId !== first) {
      throw new Error(`the next player is ${now.turn.playerId}, not ${first}`);
    }

    if (!now.order.includes(now.turn.playerId)) {
      throw new Error('the active player is not in the order');
    }
  };

/**
 * The people at the table are consistent: the removed players are not players; in a running game every player is in the
 * order or waits for the next round, never both; the turn belongs to the player of the order at the pointer, except
 * after the last player went (an empty order and an `ended` turn: the game waits for a new player); a new round puts the
 * waiting players at the end of the order.
 */
export const playerRules: Invariant = ({ phase, table, players, removed }, sim, before) => {
  const ids = players.map(({ id }) => id);

  if (removed.some(({ id }) => ids.includes(id))) {
    throw new Error('a removed player is still a player');
  }

  if (new Set(ids).size !== ids.length) {
    throw new Error('a player is twice at the table');
  }

  if (phase !== 'playing' || !table) {
    return;
  }

  const placed = [...table.order, ...table.turnSkip];

  if (placed.length !== ids.length || new Set(placed).size !== ids.length || ids.some((id) => !placed.includes(id))) {
    throw new Error(`the order ${table.order} and the waiting ${table.turnSkip} are not the players ${ids}`);
  }

  const { turn } = table;

  if ((table.order.length === 0) !== (turn.outcome === 'ended')) {
    throw new Error(`the order has ${table.order.length} players, but the turn outcome is ${turn.outcome}`);
  }

  if (!table.order.length) {
    return;
  }

  if (table.order[table.turnIndex] !== turn.playerId) {
    throw new Error(`the turn of ${turn.playerId}, but the pointer is on ${table.order[table.turnIndex]}`);
  }

  const was = before?.phase === 'playing' ? before.table : null;

  if (!was || sim.lastMove === 'undo' || table.round !== was.round + 1) {
    return;
  }

  const want = [...was.order, ...was.turnSkip].filter((id) => ids.includes(id));

  if (!isDeepStrictEqual(table.order, want) || table.turnSkip.length) {
    throw new Error(`a new round starts with the order ${table.order} (waiting ${table.turnSkip}), not ${want}`);
  }

  if (was.turnSkip.some((id) => ids.includes(id))) {
    playerCounts.turnSkipPlayerInOrder += 1;
  }
};

const askedRemoved = new WeakMap<Sim, Set<string>>();

export const removedPhonesKnow: Invariant = async (state, sim, _before, quick) => {
  if (quick) {
    return;
  }

  const asked = askedRemoved.get(sim) ?? new Set<string>();
  askedRemoved.set(sim, asked);

  for (const playerKey of asked) {
    if (!state.removed.some((removed) => removed.playerKey === playerKey)) {
      asked.delete(playerKey);
    }
  }

  for (const { playerId, playerKey } of sim.joinedPlayers) {
    if (
      state.players.some(({ id }) => id === playerId) ||
      !state.removed.some((removed) => removed.playerKey === playerKey)
    ) {
      continue;
    }

    if (asked.has(playerKey)) {
      continue;
    }

    asked.add(playerKey);
    const view = await sim.read('/player/view', playerKey);

    if (view !== JSON.stringify({ removed: true })) {
      throw new Error(`the phone of ${playerId} was not told: ${view}`);
    }
  }
};
