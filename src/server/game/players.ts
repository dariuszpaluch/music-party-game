import { MAX_TOKENS } from '../../shared/game';
import type { GameState, Player } from './state';

/** Undefined for an unknown and for a removed player. */
export const findPlayer = ({ players }: GameState, playerId: string): Player | undefined =>
  players.find(({ id }) => id === playerId);

/** Undefined when there is no table, and when the player of an ended Turn was removed. */
export const activePlayer = (state: GameState): Player | undefined =>
  state.table ? findPlayer(state, state.table.turn.playerId) : undefined;

/** Changes nothing for an unknown player. */
export const changePlayer = (state: GameState, playerId: string, change: (player: Player) => Player): GameState => ({
  ...state,
  players: state.players.map((player) => (player.id === playerId ? change(player) : player)),
});

/** A negative `by` takes tokens. The result stays between 0 and `MAX_TOKENS`: check first that the player can pay. */
export const addTokens = (player: Player, by: number): Player => ({
  ...player,
  tokens: Math.min(MAX_TOKENS, Math.max(0, player.tokens + by)),
});
