import { SKIP_COST, TRADE_COST } from '../../shared/game';
import { refuse } from './refusal';
import { checkSpend } from './spendRules';
import type { GameState, Player } from './state';
import { drawCard, insertSorted, newTurn, tableOf } from './turn';

const changePlayer = (state: GameState, playerId: string, change: (player: Player) => Player): GameState => ({
  ...state,
  players: state.players.map((player) => (player.id === playerId ? change(player) : player)),
});

export const skip = (state: GameState, playerId: string): GameState => {
  checkSpend(state, { spend: 'skip', playerId });
  const table = tableOf(state);
  const { turn } = table;
  const drawn = drawCard(table.deck) ?? refuse('deck-empty');
  const paid = changePlayer(state, playerId, (player) => ({ ...player, tokens: player.tokens - SKIP_COST }));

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
      turn:
        table.turn.playerId === playerId && table.turn.step === 'placing'
          ? { ...table.turn, position: null, selection: null, ask: null }
          : table.turn,
    },
  };
};
