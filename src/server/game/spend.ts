// What a player pays tokens for: skip the song of my turn (1) and trade tokens for a card (3). Pure rules like the rest
// of `game/`; the music of a skip goes through `turnEffects.ts`.
import { SKIP_COST, TRADE_COST } from '../../shared/game';
import { refuse } from './gameStore';
import type { GameState, Player } from './state';
import { drawCard, insertSorted, newTurn, tableOf } from './turn';

/**
 * A copy of the state with one player changed.
 * @param state - The game (not changed).
 * @param playerId - Who.
 * @param change - New player.
 */
const changePlayer = (state: GameState, playerId: string, change: (player: Player) => Player): GameState => ({
  ...state,
  players: state.players.map((player) => (player.id === playerId ? change(player) : player)),
});

/**
 * Hook for the game end ticket: runs after a player gained a card outside a turn (a trade). Today it changes
 * nothing; "target reached -> finish the round" goes here.
 * @param state - The game after the card landed.
 * @param _playerId - Who gained the card.
 * @returns the game.
 */
export const afterCardGained = (state: GameState, _playerId: string): GameState => state;

/**
 * Skip: the active player pays 1 token while they guess; the song goes to the discard pile and they get the next card.
 * @param state - Current game.
 * @param playerId - Who skips.
 * @returns the state with a new turn of the same player (no gap, no answer).
 * @throws HttpError 400 `paused`, `not-your-turn`, `no-tokens` or `deck-empty`.
 */
export const skip = (state: GameState, playerId: string): GameState => {
  const table = tableOf(state);
  const { turn } = table;
  if (table.paused) return refuse('paused');
  if (turn.playerId !== playerId || turn.step !== 'guessing' || turn.gap !== null) return refuse('not-your-turn');
  const me = state.players.find(({ id }) => id === playerId);
  if (!me || me.tokens < SKIP_COST) return refuse('no-tokens');
  const drawn = drawCard(table.deck) ?? refuse('deck-empty');
  const paid = changePlayer(state, playerId, (player) => ({ ...player, tokens: player.tokens - SKIP_COST }));
  return {
    ...paid,
    table: {
      ...table,
      deck: drawn.deck,
      discard: [...table.discard, turn.card],
      turn: newTurn(playerId, drawn.card),
    },
  };
};

/**
 * Trade: any player pays 3 tokens, at any time of a running game, and the top card of the deck goes into the right place of
 * their timeline. No guessing.
 * @param state - Current game.
 * @param playerId - Who trades.
 * @returns the state with the card on the timeline and the trade noted for the TV.
 * @throws HttpError 400 `not-playing`, `paused`, `no-player`, `locked-in`, `no-tokens` or `deck-empty`.
 */
export const trade = (state: GameState, playerId: string): GameState => {
  const table = tableOf(state);
  if (table.paused) return refuse('paused');
  const me = state.players.find(({ id }) => id === playerId) ?? refuse('no-player');
  // The active player has locked in: nothing on their timeline may change before the reveal
  if (table.turn.step === 'stealing' && table.turn.playerId === playerId) return refuse('locked-in');
  if (me.tokens < TRADE_COST) return refuse('no-tokens');
  // The song of the turn is not in the deck, so a trade never draws it
  const drawn = drawCard(table.deck) ?? refuse('deck-empty');
  const paid = changePlayer(state, playerId, (player) => ({
    ...player,
    tokens: player.tokens - TRADE_COST,
    timeline: insertSorted(player.timeline, drawn.card),
  }));
  const traded: GameState = {
    ...paid,
    table: {
      ...table,
      deck: drawn.deck,
      lastTrade: { id: (table.lastTrade?.id ?? 0) + 1, playerId, card: drawn.card },
    },
  };
  return afterCardGained(traded, playerId);
};
