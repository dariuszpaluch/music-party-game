import { MAX_TOKENS } from '../../shared/game';
import type { GameState, Player, PlayingGame } from './state';

/** Undefined for an unknown and for a removed player. */
export const findPlayer = ({ players }: GameState, playerId: string): Player | undefined =>
  players.find(({ id }) => id === playerId);

/** Undefined when the player of an ended Turn was removed. */
export const activePlayer = (state: PlayingGame): Player | undefined => findPlayer(state, state.table.turn.playerId);

/** Changes nothing for an unknown player. */
export const changePlayer = <Game extends GameState>(
  state: Game,
  playerId: string,
  change: (player: Player) => Player,
): Game => ({
  ...state,
  players: state.players.map((player) => (player.id === playerId ? change(player) : player)),
});

/** A negative `by` takes tokens. The result stays between 0 and `MAX_TOKENS`: check first that the player can pay. */
export const addTokens = (player: Player, by: number): Player => ({
  ...player,
  tokens: Math.min(MAX_TOKENS, Math.max(0, player.tokens + by)),
});
