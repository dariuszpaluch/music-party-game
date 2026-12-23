import { SKIP_COST, TRADE_COST } from '../../shared/game';
import { addTokens, changePlayer } from './players';
import { refuse } from './refusal';
import { checkSpend } from './spendRules';
import type { GameState } from './state';
import { insertSorted } from './timeline';
import { drawCard, newTurn, tableOf } from './turn';

export const skip = (state: GameState, playerId: string): GameState => {
  checkSpend(state, { spend: 'skip', playerId });
  const table = tableOf(state);
  const { turn } = table;
  const drawn = drawCard(table.deck) ?? refuse('deck-empty');
  const paid = changePlayer(state, playerId, (player) => addTokens(player, -SKIP_COST));

  return {
    ...paid,
    table: {
      ...table,
      deck: drawn.deck,
      droppedCards: [...table.droppedCards, turn.card],
      turn: newTurn(playerId, drawn.card),
    },
  };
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
