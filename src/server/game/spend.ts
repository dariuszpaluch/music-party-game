import { SKIP_COST, TRADE_COST } from '../../shared/game';
import { refuse } from './gameStore';
import type { GameState, Player } from './state';
import { drawCard, insertSorted, newTurn, tableOf } from './turn';

const changePlayer = (state: GameState, playerId: string, change: (player: Player) => Player): GameState => ({
  ...state,
  players: state.players.map((player) => (player.id === playerId ? change(player) : player)),
});

/** The active player pays 1 token while they guess (also in the title step); the song goes to the discard pile and they get the next card. */
export const skip = (state: GameState, playerId: string): GameState => {
  const table = tableOf(state);
  const { turn } = table;

  if (table.paused) {
    return refuse('paused');
  }

  if (turn.playerId !== playerId || turn.step !== 'guessing') {
    return refuse('not-your-turn');
  }

  const me = state.players.find(({ id }) => id === playerId);

  if (!me || me.tokens < SKIP_COST) {
    return refuse('no-tokens');
  }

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

/** Any player pays 3 tokens, at any time of a running game, and the top card of the deck goes into the right place of their timeline. No guessing. */
export const trade = (state: GameState, playerId: string): GameState => {
  const table = tableOf(state);

  if (table.paused) {
    return refuse('paused');
  }

  const me = state.players.find(({ id }) => id === playerId) ?? refuse('no-player');

  // The active player has locked in: nothing on their timeline may change before the reveal
  if (table.turn.step === 'stealing' && table.turn.playerId === playerId) {
    return refuse('locked-in');
  }

  if (me.tokens < TRADE_COST) {
    return refuse('no-tokens');
  }

  // The song of the turn is not in the deck, so a trade never draws it
  const drawn = drawCard(table.deck) ?? refuse('deck-empty');
  const paid = changePlayer(state, playerId, (player) => ({
    ...player,
    tokens: player.tokens - TRADE_COST,
    timeline: insertSorted(player.timeline, drawn.card),
  }));

  return {
    ...paid,
    table: {
      ...table,
      deck: drawn.deck,
      lastTrade: { id: (table.lastTrade?.id ?? 0) + 1, playerId, card: drawn.card },
      // A new card shifts the gaps of the active player's timeline: a gap they picked or selected is no longer right, so they pick
      // again (with a new gap-pick clock)
      turn:
        table.turn.playerId === playerId && table.turn.step === 'guessing'
          ? { ...table.turn, gap: null, selected: null, ask: null }
          : table.turn,
    },
  };
};
