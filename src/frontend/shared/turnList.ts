import type { PublicPlayer, TableView } from '../../shared/game';
import { rankByScore } from '../../shared/ranking';

/** A late player (not in the order yet) goes last. */
export const turnOrderOf = (order: readonly string[], players: readonly PublicPlayer[]): PublicPlayer[] => {
  const seated = order.flatMap((id) => players.filter((player) => player.id === id));

  return [...seated, ...players.filter(({ id }) => !order.includes(id))];
};

export const nextPlayerOf = (
  { order, turn, tieBreak }: Pick<TableView, 'order' | 'turn' | 'tieBreak'>,
  players: readonly PublicPlayer[],
): PublicPlayer | undefined => {
  // In a tie-break only the tied leaders take turns
  const playing = tieBreak?.length ? order.filter((id) => tieBreak.includes(id)) : order;

  return players.find(({ id }) => id === playing[(playing.indexOf(turn.playerId) + 1) % playing.length]);
};

export const placesOf = (players: readonly PublicPlayer[]): Map<string, number> =>
  new Map(rankByScore(players).map(({ playerId, place }) => [playerId, place]));
