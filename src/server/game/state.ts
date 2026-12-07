import { z } from 'zod';
import { EDITIONS, type EditionCode } from '../../shared/decks';
import { MUSIC_PROBLEMS } from '../../shared/music';
import { OUTCOMES, PHASES, TURN_STEPS } from '../../shared/game';

const EDITION_CODES = EDITIONS.map(({ code }) => code) as [EditionCode, ...EditionCode[]];

/** A song card of the game: the deck card without its editions. */
export const cardSchema = z.object({
  trackId: z.string(),
  title: z.string(),
  artist: z.string(),
  year: z.number().int(),
});
export type Card = z.infer<typeof cardSchema>;

export const playerSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  /** Secret of the seat: the phone sends it to get the same player back. */
  token: z.string(),
  joinedAt: z.string(),
  /** Face-up cards, sorted by year. Empty in the lobby. */
  timeline: z.array(cardSchema).default([]),
});
export type Player = z.infer<typeof playerSchema>;

/** The current turn. `gap` is set by the lock-in; `outcome` and `cover` by the reveal. */
export const turnSchema = z.object({
  playerId: z.string(),
  card: cardSchema,
  step: z.enum(TURN_STEPS),
  gap: z.number().int().nullable(),
  outcome: z.enum(OUTCOMES).nullable(),
  /** Cover image URL of the card, looked up after the reveal. */
  cover: z.string().nullable(),
  /** Why the song does not play; the host sees it with a retry button. */
  problem: z.enum(MUSIC_PROBLEMS).nullable(),
});
export type Turn = z.infer<typeof turnSchema>;

/** The running game. `deck` never leaves the server. `order` holds player ids; `turnIndex` points into it. */
export const tableSchema = z.object({
  editions: z.array(z.enum(EDITION_CODES)),
  deck: z.array(cardSchema),
  discard: z.array(cardSchema),
  order: z.array(z.string()),
  turnIndex: z.number().int(),
  round: z.number().int(),
  turn: turnSchema,
});
export type Table = z.infer<typeof tableSchema>;

/** The whole game, saved as one kv document. `table` is set while the phase is `playing`. */
export const gameSchema = z.object({
  phase: z.enum(PHASES),
  players: z.array(playerSchema),
  table: tableSchema.nullable().default(null),
});
export type GameState = z.infer<typeof gameSchema>;

/**
 * An empty lobby.
 * @returns the state of a new game.
 */
export const newGame = (): GameState => ({ phase: 'lobby', players: [], table: null });
