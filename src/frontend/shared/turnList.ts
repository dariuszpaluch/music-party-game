// The player list of the turn on the TV: who plays when, who comes next and where everyone stands.
import type { PublicPlayer, TableView } from '../../shared/game';
import { rankByScore } from '../../shared/ranking';

/**
 * The players in turn order. A late player (not in the order yet) goes last.
 * @param order - The turn order of the table (player ids).
 * @param players - Everyone at the table.
 * @returns the players, the first to play first.
 */
export const turnOrderOf = (order: readonly string[], players: readonly PublicPlayer[]): PublicPlayer[] => {
  const seated = order.flatMap((id) => players.filter((player) => player.id === id));
  return [...seated, ...players.filter(({ id }) => !order.includes(id))];
};

/**
 * The player after the active one in the turn order.
 * @param table - The table.
 * @param players - Everyone at the table.
 * @returns the next player, or undefined when nobody is at the table.
 */
export const nextPlayerOf = (
  { order, turn, tieBreak }: Pick<TableView, 'order' | 'turn' | 'tieBreak'>,
  players: readonly PublicPlayer[],
): PublicPlayer | undefined => {
  // In a tie-break only the tied leaders take turns
  const playing = tieBreak?.length ? order.filter((id) => tieBreak.includes(id)) : order;
  return players.find(({ id }) => id === playing[(playing.indexOf(turn.playerId) + 1) % playing.length]);
};

/**
 * The place of every player: the rule of the end screen (cards, then tokens; equal score shares a place).
 * @param players - Everyone at the table.
 * @returns the place by player id.
 */
export const placesOf = (players: readonly PublicPlayer[]): Map<string, number> =>
  new Map(rankByScore(players).map(({ playerId, place }) => [playerId, place]));
