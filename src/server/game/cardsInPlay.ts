import { drawCard } from './deck';
import type { Card, GameState, PlayingGame, StartedGame, Table } from './state';
import { newTurn } from './turn';

export type CardEdit = Partial<Pick<Card, 'title' | 'artist' | 'year'>>;

/**
 * Changes the Card of the Song in the Deck, in the Turn and in what an Undo puts back there. A Card on a Timeline and a
 * Dropped card keep the old data.
 */
export const editCard = (state: GameState, spotifyId: string, edit: CardEdit): GameState => {
  if (state.phase === 'lobby') {
    return state;
  }

  const edited = (card: Card): Card => (card.spotifyId === spotifyId ? { ...card, ...edit } : card);
  const withEdit = (table: Table): Table => ({
    ...table,
    deck: table.deck.map(edited),
    turn: { ...table.turn, card: edited(table.turn.card) },
  });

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

/**
 * Takes the Songs out of the Cards still to come: the Deck, the Cards that still load and what an Undo puts back into
 * the Deck. The Song in play stays.
 */
export const removeFromDeck = (state: GameState, spotifyIds: readonly string[]): GameState => {
  if (state.phase === 'lobby') {
    return state;
  }

  const removed = new Set(spotifyIds);
  const isKept = (card: Card): boolean => !removed.has(card.spotifyId);

  return {
    ...state,
    table: {
      ...state.table,
      deck: state.table.deck.filter(isKept),
      upcoming: state.table.upcoming.filter((spotifyId) => !removed.has(spotifyId)),
    },
    undo: state.undo.map((entry) => ({ ...entry, drawn: entry.drawn.filter(isKept) })),
  };
};

/** The Cards that left the Deck: the Card of the Turn, the Dropped cards and the Timelines. */
export const drawnCards = ({ table, players }: StartedGame): Card[] => [
  table.turn.card,
  ...table.droppedCards,
  ...players.flatMap(({ timeline }) => timeline),
];

const isInGame = (state: PlayingGame, spotifyId: string): boolean =>
  [...state.table.deck, ...drawnCards(state)].some((card) => card.spotifyId === spotifyId);

/**
 * Puts the loaded Card at the end of the Deck. `card` null drops the Song. Changes nothing when the Song is not the
 * next one to load any more (it was switched off, or a new game started).
 */
export const takeLoaded = (state: GameState, spotifyId: string, card: Card | null): GameState => {
  if (state.phase !== 'playing' || state.table.upcoming[0] !== spotifyId) {
    return state;
  }

  const { table } = state;
  const add = card && !isInGame(state, spotifyId) ? [card] : [];

  return { ...state, table: { ...table, deck: [...table.deck, ...add], upcoming: table.upcoming.slice(1) } };
};

/**
 * The same Player gets the next Card in a new Turn, and the old Card becomes a Dropped card. Undefined when no Card is
 * left. Throws `CardStillLoads` when the next Card is not loaded yet.
 */
export const swapCard = (state: PlayingGame): PlayingGame | undefined => {
  const { table } = state;
  const drawn = drawCard(table);

  if (!drawn) {
    return undefined;
  }

  return {
    ...state,
    table: {
      ...table,
      deck: drawn.deck,
      droppedCards: [...table.droppedCards, table.turn.card],
      turn: newTurn(table.turn.playerId, drawn.card),
    },
  };
};
