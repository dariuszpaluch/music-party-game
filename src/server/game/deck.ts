import type { Card, Table } from './state';

/** Undefined when the Deck has no Card to draw. */
export const drawCard = (deck: readonly Card[]): { card: Card; deck: Card[] } | undefined =>
  deck.length ? { card: deck[0], deck: deck.slice(1) } : undefined;

/** True when the Deck has no card left, also none in `upcoming`: the app loads an upcoming card before it draws. */
export const deckIsEmpty = ({ deck, upcoming }: Table): boolean => !deck.length && !upcoming.length;
