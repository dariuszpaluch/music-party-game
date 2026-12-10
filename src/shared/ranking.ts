import type { Standing } from './game';

/** What the ranking needs of a player: the server's `Player` and the public one both have it. */
type Scored = { id: string; tokens: number; timeline: readonly unknown[] };

/**
 * Whether two players score the same: same cards, same tokens.
 * @param a - A player.
 * @param b - Another player.
 */
export const sameScore = (a: Scored, b: Scored): boolean =>
  a.timeline.length === b.timeline.length && a.tokens === b.tokens;

/**
 * The ranking: most cards first, then more tokens. Equal on both = the same place (1, 1, 3). Players with the same
 * score keep the given order. The server (end screen) and the TV (turn list) share this one rule.
 * @param players - Everyone at the table.
 * @returns one standing per player, best first.
 */
export const rankByScore = (players: readonly Scored[]): Standing[] => {
  const sorted = [...players].sort((a, b) => b.timeline.length - a.timeline.length || b.tokens - a.tokens);
  return sorted.map((player) => ({
    playerId: player.id,
    place: sorted.findIndex((other) => sameScore(other, player)) + 1,
  }));
};
