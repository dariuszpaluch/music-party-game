import { SKIP_COST, TRADE_COST } from '../../shared/game';
import { swapCard } from './cardsInPlay';
import { drawCard } from './deck';
import { addTokens, changePlayer } from './players';
import { refuse } from './refusal';
import { checkSpend } from './spendRules';
import type { GameState } from './state';
import { tableOf } from './table';
import { insertSorted } from './timeline';

export const skip = (state: GameState, playerId: string): GameState => {
  checkSpend(state, { spend: 'skip', playerId });
  const swapped = swapCard(state) ?? refuse('deck-empty');

  return changePlayer(swapped, playerId, (player) => addTokens(player, -SKIP_COST));
};

export const trade = (state: GameState, playerId: string): GameState => {
  checkSpend(state, { spend: 'trade', playerId });
  const table = tableOf(state);
  const drawn = drawCard(table.deck) ?? refuse('deck-empty');
  const paid = changePlayer(state, playerId, (player) => ({
    ...addTokens(player, -TRADE_COST),
    timeline: insertSorted(player.timeline, drawn.card),
  }));

  return {
    ...paid,
    table: {
      ...table,
      deck: drawn.deck,
      lastTrade: { id: (table.lastTrade?.id ?? 0) + 1, playerId, card: drawn.card },
    },
  };
};
