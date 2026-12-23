import { MAX_TOKENS } from '../../shared/game';
import type { GameState, Player, PlayingGame } from './state';

/** Undefined for an unknown and for a removed player. */
export const findPlayer = ({ players }: GameState, playerId: string): Player | undefined =>
  players.find(({ id }) => id === playerId);

/** @throws when the player is not at the table. */
export const playerAtTable = (state: GameState, playerId: string): Player => {
  const player = findPlayer(state, playerId);

  if (!player) {
    throw new Error('the player is not at the table');
  }

  return player;
};

/** @throws after the removal of the Active player: the Turn has then ended with no Answer. */
export const activePlayer = (state: PlayingGame): Player => playerAtTable(state, state.table.turn.playerId);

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
