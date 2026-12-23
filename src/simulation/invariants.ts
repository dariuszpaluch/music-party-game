import { MAX_TOKENS } from '../shared/game';
import type { Invariant } from './harness';
import { spotifyFails } from './testCollections';

/**
 * Every card is in exactly one place: the deck, the Dropped cards, a timeline, the open turn or the queue (`upcoming`).
 * A revealed turn is not a place, so a revealed card that was placed nowhere is reported as lost.
 */
export const cardsInOnePlace: Invariant = ({ table, players }, { cards }) => {
  if (!table) {
    return;
  }

  const placed = [...table.deck, ...table.droppedCards, ...players.flatMap(({ timeline }) => timeline)];
  const { card } = table.turn;
  const open = table.turn.step === 'placing' || table.turn.step === 'stealing';
  const places = [...placed, ...(open ? [card] : [])].map(({ spotifyId }) => spotifyId).concat(table.upcoming);
  const seen = new Set<string>();
  const twice = places.filter((id) => {
    const again = seen.has(id);
    seen.add(id);

    return again;
  });
  const lost = [...cards].filter((id) => !seen.has(id) && !spotifyFails(id));
  const extra = [...seen].filter((id) => !cards.has(id));

  if (twice.length || lost.length || extra.length) {
    throw new Error(`cards: twice ${twice.join(',')} | lost ${lost.join(',')} | not of this game ${extra.join(',')}`);
  }
};

export const timelinesSorted: Invariant = ({ players }) => {
  players.forEach(({ name, timeline }) => {
    if (timeline.some((card, i) => i > 0 && timeline[i - 1].year > card.year)) {
      throw new Error(`timeline of ${name} is not sorted: ${timeline.map(({ year }) => year).join(',')}`);
    }
  });
};

export const tokensInRange: Invariant = ({ players }) => {
  players.forEach(({ name, tokens }) => {
    if (tokens < 0 || tokens > MAX_TOKENS) {
      throw new Error(`${name} has ${tokens} tokens`);
    }
  });
};

export const basicInvariants: Invariant[] = [cardsInOnePlace, timelinesSorted, tokensInRange];
