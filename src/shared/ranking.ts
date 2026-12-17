import type { Standing } from './game';

type Scored = { id: string; tokens: number; timeline: readonly unknown[] };

export const sameScore = (a: Scored, b: Scored): boolean =>
  a.timeline.length === b.timeline.length && a.tokens === b.tokens;

/** Equal cards and tokens share a place (1, 1, 3). Players with the same score keep the given order. */
export const rankByScore = (players: readonly Scored[]): Standing[] => {
  const sorted = [...players].sort((a, b) => b.timeline.length - a.timeline.length || b.tokens - a.tokens);

  return sorted.map((player) => ({
    playerId: player.id,
    place: sorted.findIndex((other) => sameScore(other, player)) + 1,
  }));
};
