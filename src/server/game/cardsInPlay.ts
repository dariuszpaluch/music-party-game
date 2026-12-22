import type { Card, GameState, Table } from './state';

export type CardEdit = Partial<Pick<Card, 'title' | 'artist' | 'year'>>;

/**
 * Changes the Card of the Song in the Deck, in the Turn and in what an Undo puts back there. A Card on a Timeline and a
 * Dropped card keep the old data.
 */
export const editCard = (state: GameState, spotifyId: string, edit: CardEdit): GameState => {
  const edited = (card: Card): Card => (card.spotifyId === spotifyId ? { ...card, ...edit } : card);
  const withEdit = (table: Table | null): Table | null =>
    table && { ...table, deck: table.deck.map(edited), turn: { ...table.turn, card: edited(table.turn.card) } };

  return {
    ...state,
    table: withEdit(state.table),
    undo: state.undo.map((entry) => ({
      ...entry,
      snapshot: { ...entry.snapshot, table: withEdit(entry.snapshot.table) },
      drawn: entry.drawn.map(edited),
    })),
  };
};
