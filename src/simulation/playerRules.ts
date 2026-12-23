import { isDeepStrictEqual } from 'util';

import type { GameState } from '../server/game/state';
import { PLAYER_COLORS, START_TOKENS } from '../shared/game';
import { queueIds, type Invariant, type Sent, type Sim } from './harness';

export const playerCounts = { refundInWindow: 0, everybodyThenAdd: 0, turnSkipPlayerInOrder: 0 };

export const resetPlayerCounts = (): void => {
  Object.assign(playerCounts, { refundInWindow: 0, everybodyThenAdd: 0, turnSkipPlayerInOrder: 0 });
};

export const countPlayerCase = (name: keyof typeof playerCounts): void => {
  playerCounts[name] += 1;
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
  state.players.length < PLAYER_COLORS.length && (state.phase !== 'playing' || state.table.deck.length > 0);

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

    if (before.phase !== 'playing') {
      if (me.timeline.length || !isDeepStrictEqual(after.table, before.table)) {
        throw new Error('a join outside a running game gave a card or changed the table');
      }

      return;
    }

    const { table } = before;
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

  if (phase !== 'playing') {
    return;
  }

  const placed = [...table.order, ...table.turnSkip];

  if (placed.length !== ids.length || new Set(placed).size !== ids.length || ids.some((id) => !placed.includes(id))) {
    throw new Error(`the order ${table.order} and the waiting ${table.turnSkip} are not the players ${ids}`);
  }

  const { turn } = table;

  const outcome = turn.step === 'revealed' ? turn.outcome : null;

  if ((table.order.length === 0) !== (outcome === 'ended')) {
    throw new Error(`the order has ${table.order.length} players, but the turn outcome is ${outcome}`);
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
    countPlayerCase('turnSkipPlayerInOrder');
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
