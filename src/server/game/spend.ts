import { SKIP_COST, TRADE_COST } from '../../shared/game';
import { refuse } from './gameStore';
import type { GameState, Player } from './state';
import { drawCard, insertSorted, newTurn, tableOf } from './turn';

const changePlayer = (state: GameState, playerId: string, change: (player: Player) => Player): GameState => ({
  ...state,
  players: state.players.map((player) => (player.id === playerId ? change(player) : player)),
});

export const skip = (state: GameState, playerId: string): GameState => {
  const table = tableOf(state);
  const { turn } = table;

  if (table.paused) {
    return refuse('paused');
  }

  if (turn.playerId !== playerId || turn.step !== 'placing') {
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
      droppedCards: [...table.droppedCards, turn.card],
      turn: newTurn(playerId, drawn.card),
    },
  };
};

export const trade = (state: GameState, playerId: string): GameState => {
  const table = tableOf(state);

  if (table.paused) {
    return refuse('paused');
  }

  const me = state.players.find(({ id }) => id === playerId) ?? refuse('no-player');

  if (table.turn.step === 'stealing' && table.turn.playerId === playerId) {
    return refuse('answer-given');
  }

  if (me.tokens < TRADE_COST) {
    return refuse('no-tokens');
  }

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
