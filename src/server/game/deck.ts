import type { Card, Table } from './state';

/** The Deck has no Card yet, but one still loads. It is not a `Refusal`: the Deck loader runs the change again later. */
export class CardStillLoads extends Error {}

/** True when the Deck has no card left, also none in `upcoming`. */
export const deckIsEmpty = ({ deck, upcoming }: Table): boolean => !deck.length && !upcoming.length;

/**
 * Undefined when no Card is left. Throws `CardStillLoads` when the next Card is not loaded yet, so ask for a Card only
 * when the rule needs one.
 */
export const drawCard = (table: Table): { card: Card; deck: Card[] } | undefined => {
  if (deckIsEmpty(table)) {
    return undefined;
  }

  const [card, ...deck] = table.deck;

  if (!card) {
    throw new CardStillLoads('the next Card still loads');
  }

  return { card, deck };
};
