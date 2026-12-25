import { deckIsEmpty, drawCard } from './deck';
import { finishGame, leadersOf, targetReached } from './ending';
import { refuse } from './refusal';
import type { PlayingGame, StartedGame, Table } from './state';
import { unpausedTableOf } from './table';
import { newTurn } from './turn';

const moveTo = (table: Table, index: number): Table => {
  const plays = (id: string): boolean => !table.tieBreak?.length || table.tieBreak.includes(id);
  const found = table.order.findIndex((id, i) => i >= index && plays(id));

  if (found !== -1) {
    return { ...table, turnIndex: found };
  }

  const order = [...table.order, ...table.turnSkip];

  return { ...table, order, turnSkip: [], turnIndex: Math.max(0, order.findIndex(plays)), round: table.round + 1 };
};

const nextTable = (state: PlayingGame, table: Table, index: number): Table | undefined => {
  const moved = moveTo(table, index);

  if (moved.round === table.round) {
    return moved;
  }

  if (!table.tieBreak && !targetReached(state)) {
    return moved;
  }

  const leaders = leadersOf(state.players);

  return leaders.length < 2 ? undefined : moveTo({ ...table, tieBreak: leaders }, table.order.length);
};

const leadersOfUnfinishedTieBreak = (table: Table, index: number): string[] | undefined =>
  table.tieBreak && moveTo(table, index).round === table.round ? table.tieBreak : undefined;

type WhoComesNext =
  | { kind: 'turn'; table: Table; playerId: string }
  | { kind: 'end'; shared?: string[] }
  | { kind: 'nobody' };

/**
 * Who plays the next Turn, or the end of the game. The search starts at `index` of the Turn order and can go on in a new
 * Round or a Tie-break. `nobody`: nobody is in the Turn order and nobody has a Turn skip. Changes nothing. A Card that
 * still loads counts as a Card of the Deck. The scores come from `state`, which may be older than `table`.
 */
export const whoComesNext = (state: PlayingGame, table: Table, index: number): WhoComesNext => {
  if (deckIsEmpty(table)) {
    return { kind: 'end', shared: leadersOfUnfinishedTieBreak(table, index) };
  }

  const moved = nextTable(state, table, index);

  if (!moved) {
    return { kind: 'end' };
  }

  const playerId = moved.order[moved.turnIndex];

  return playerId ? { kind: 'turn', table: moved, playerId } : { kind: 'nobody' };
};

/**
 * Starts the Turn of the player that `whoComesNext` gives, or ends the game with `table`. Refused when nobody can play.
 * Draws a Card only for a new Turn.
 */
export const startNextTurn = (state: PlayingGame, table: Table, index: number): StartedGame => {
  const coming = whoComesNext(state, table, index);

  switch (coming.kind) {
    case 'turn': {
      const { card, deck } = drawCard(coming.table) ?? refuse('deck-empty');

      return { ...state, table: { ...coming.table, deck, turn: newTurn(coming.playerId, card) } };
    }

    case 'end':
      return finishGame({ ...state, table }, coming.shared);
    case 'nobody':
      return refuse('no-players');
  }
};

export const next = (state: PlayingGame): StartedGame => {
  const table = unpausedTableOf(state);

  if (table.turn.step !== 'revealed') {
    return refuse('not-revealed');
  }

  return startNextTurn(state, table, table.turnIndex + 1);
};
