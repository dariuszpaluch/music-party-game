import { z } from 'zod';
import { PHASES } from '../../shared/game';

export const playerSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  /** Secret of the seat: the phone sends it to get the same player back. */
  token: z.string(),
  joinedAt: z.string(),
});
export type Player = z.infer<typeof playerSchema>;

/** The whole game, saved as one kv document. */
export const gameSchema = z.object({
  phase: z.enum(PHASES),
  players: z.array(playerSchema),
});
export type GameState = z.infer<typeof gameSchema>;

/**
 * An empty lobby.
 * @returns the state of a new game.
 */
export const newGame = (): GameState => ({ phase: 'lobby', players: [] });
