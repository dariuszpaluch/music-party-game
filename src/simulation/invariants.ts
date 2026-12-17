import { MAX_TOKENS } from '../shared/game';
import { spotifyFails, type Invariant } from './harness';

/**
 * Every card of the game is in exactly one place: the deck, the discard pile, a timeline or the current turn (or
 * still queued, for a deck with only Spotify links). After the
 * reveal the turn only shows its card: it counts as a place only while the card is not in a timeline or on the discard
 * pile yet (so a revealed card that was placed nowhere is reported as lost, whatever made the step `revealed`).
 */
export const cardsInOnePlace: Invariant = ({ table, players }, { cards }) => {
  if (!table) {
    return;
  }

  const placed = [...table.deck, ...table.discard, ...players.flatMap(({ timeline }) => timeline)];
  const { card } = table.turn;
  // A card that is guessed is only in the turn. A revealed card must already be placed: never count the turn for it
  const open = table.turn.step === 'guessing' || table.turn.step === 'stealing';
  // `upcoming`: a card of a deck with only Spotify links, not loaded yet
  const places = [...placed, ...(open ? [card] : [])].map(({ trackId }) => trackId).concat(table.upcoming);
  const seen = new Set<string>();
  const twice = places.filter((id) => {
    const again = seen.has(id);
    seen.add(id);

    return again;
  });
  // A queued card whose data Spotify cannot give leaves the game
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
