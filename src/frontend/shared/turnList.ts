import type { PublicPlayer, TableView } from '../../shared/game';
import { rankByScore } from '../../shared/ranking';

/** A player with a Turn skip (not in the order yet) goes last. */
export const turnOrderOf = <T extends PublicPlayer>(order: readonly string[], players: readonly T[]): T[] => {
  const inOrder = order.flatMap((id) => players.filter((player) => player.id === id));

  return [...inOrder, ...players.filter(({ id }) => !order.includes(id))];
};

export const nextPlayerOf = (
  { order, turn, tieBreak }: Pick<TableView, 'order' | 'turn' | 'tieBreak'>,
  players: readonly PublicPlayer[],
): PublicPlayer | undefined => {
  const playing = tieBreak?.length ? order.filter((id) => tieBreak.includes(id)) : order;

  return players.find(({ id }) => id === playing[(playing.indexOf(turn.playerId) + 1) % playing.length]);
};

export const placesOf = (players: readonly PublicPlayer[]): Map<string, number> =>
  new Map(rankByScore(players).map(({ playerId, place }) => [playerId, place]));
