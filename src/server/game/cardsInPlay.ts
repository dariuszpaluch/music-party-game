import type { MusicProblem } from '../../shared/music';
import { drawCard } from './deck';
import type { Card, GameState, Table, Turn } from './state';
import { tableOf, withTurn } from './table';
import { newTurn } from './turn';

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

/**
 * Takes the Songs out of the Cards still to come: the Deck, the Cards that still load and what an Undo puts back into
 * the Deck. The Song in play stays.
 */
export const removeFromDeck = (state: GameState, spotifyIds: readonly string[]): GameState => {
  const removed = new Set(spotifyIds);
  const isKept = (card: Card): boolean => !removed.has(card.spotifyId);

  return {
    ...state,
    table: state.table && {
      ...state.table,
      deck: state.table.deck.filter(isKept),
      upcoming: state.table.upcoming.filter((spotifyId) => !removed.has(spotifyId)),
    },
    undo: state.undo.map((entry) => ({ ...entry, drawn: entry.drawn.filter(isKept) })),
  };
};

const isInGame = ({ table, players }: GameState, spotifyId: string): boolean =>
  !!table &&
  [table.deck, table.droppedCards, [table.turn.card], ...players.map(({ timeline }) => timeline)].some((cards) =>
    cards.some((card) => card.spotifyId === spotifyId),
  );

/**
 * Puts the loaded Card at the end of the Deck. `card` null drops the Song. Changes nothing when the Song is not the
 * next one to load any more (it was switched off, or a new game started).
 */
export const takeLoaded = (state: GameState, spotifyId: string, card: Card | null): GameState => {
  const table = state.table;

  if (state.phase !== 'playing' || table?.upcoming[0] !== spotifyId) {
    return state;
  }

  const add = card && !isInGame(state, spotifyId) ? [card] : [];

  return { ...state, table: { ...table, deck: [...table.deck, ...add], upcoming: table.upcoming.slice(1) } };
};

/**
 * The same Player gets the next Card in a new Turn, and the old Card becomes a Dropped card. Undefined when the Deck has
 * no Card to draw. Refused with `not-playing` when no game runs.
 */
export const swapCard = (state: GameState): GameState | undefined => {
  const table = tableOf(state);
  const drawn = drawCard(table.deck);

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

const isCurrent = (state: GameState, spotifyId: string, step: Turn['step']): boolean =>
  state.table?.turn.card.spotifyId === spotifyId && state.table.turn.step === step;

/** With no card left the card stays and the host sees the problem. Returns the same object when the turn moved on. */
export const skipUnavailable = (state: GameState, spotifyId: string): GameState => {
  if (!isCurrent(state, spotifyId, 'placing')) {
    return state;
  }

  return swapCard(state) ?? withTurn(state, { problem: 'song-unavailable' });
};

export const setProblem = (state: GameState, spotifyId: string, problem: MusicProblem | null): GameState =>
  state.table?.turn.card.spotifyId === spotifyId ? withTurn(state, { problem }) : state;

export const setDuration = (state: GameState, spotifyId: string, durationMs: number | null): GameState =>
  state.table?.turn.card.spotifyId === spotifyId ? withTurn(state, { durationMs }) : state;

/** Ignored before the reveal or when the turn moved on. */
export const setCover = (state: GameState, spotifyId: string, cover: string): GameState =>
  isCurrent(state, spotifyId, 'revealed') ? withTurn(state, { cover }) : state;
