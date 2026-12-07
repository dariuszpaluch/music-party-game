// What each screen may see. Every byte a browser gets about the game goes through these functions.
import type { HostView, PlayerView, PublicPlayer } from '../../shared/game';
import type { GameState, Player } from './state';

/**
 * A player without the seat token.
 * @param player - Stored player.
 * @returns the public part.
 */
const publicPlayer = ({ id, name, color }: Player): PublicPlayer => ({ id, name, color });

/**
 * The host screen (the TV): everyone at the table.
 * @param state - Current game.
 * @returns the host view.
 */
export const hostView = (state: GameState): HostView => ({
  phase: state.phase,
  players: state.players.map(publicPlayer),
});

/**
 * One phone: the table plus its own seat.
 * @param state - Current game.
 * @param playerId - The phone's player.
 * @returns the view, or undefined when the player is not in the game.
 */
export const playerView = (state: GameState, playerId: string): PlayerView | undefined => {
  const me = state.players.find((player) => player.id === playerId);
  if (!me) return undefined;
  return { ...hostView(state), me: publicPlayer(me) };
};
