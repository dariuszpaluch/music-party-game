import type { PublicPlayer } from '../../shared/game';
import { rankByScore } from '../../shared/ranking';

/** A player with a Turn skip (not in the order yet) goes last. */
export const turnOrderOf = <T extends PublicPlayer>(order: readonly string[], players: readonly T[]): T[] => {
  const inOrder = order.flatMap((id) => players.filter((player) => player.id === id));

  return [...inOrder, ...players.filter(({ id }) => !order.includes(id))];
};

export const placesOf = (players: readonly PublicPlayer[]): Map<string, number> =>
  new Map(rankByScore(players).map(({ playerId, place }) => [playerId, place]));
