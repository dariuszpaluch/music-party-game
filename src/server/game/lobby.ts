import { NAME_MAX_LENGTH, PLAYER_COLORS, START_TOKENS, type JoinError } from '../../shared/game';
import type { GameState, Player } from './state';
import { drawCard } from './turn';

export type JoinInput = {
  name: string;
  id: string;
  token: string;
  joinedAt: string;
  /** False for a player the host adds by hand (default true). */
  phone?: boolean;
};
export type JoinResult = { ok: true; state: GameState; player: Player } | { ok: false; error: JoinError };

/**
 * The form of a name used to find duplicates: no case, no Polish letters ("Łukasz" = "lukasz").
 * @param name - A trimmed name.
 * @returns the comparison key.
 */
const nameKey = (name: string): string =>
  name.toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/\p{M}/gu, '');

/**
 * Checks a typed name against the players already in the game.
 * @param state - Current game.
 * @param name - Trimmed name.
 * @returns the refusal, or undefined when the name is fine.
 */
const nameError = (state: GameState, name: string): JoinError | undefined => {
  if (!name) return 'name-empty';
  // Count characters, not UTF-16 units
  if ([...name].length > NAME_MAX_LENGTH) return 'name-too-long';
  const key = nameKey(name);
  if (state.players.some((player) => nameKey(player.name) === key)) return 'name-taken';
  return undefined;
};

/**
 * Seats a new player. In the lobby they just wait. In a running game they are a late player: a starting card from the
 * deck and the start tokens at once, and a place at the end of the order when the next round starts.
 * @param state - Current game (not changed).
 * @param input - Typed name, and the id, token and time made by the caller.
 * @returns the new state and player, or why the join is refused.
 */
export const joinLobby = (state: GameState, { name, id, token, joinedAt, phone = true }: JoinInput): JoinResult => {
  const trimmed = name.trim();
  const error = nameError(state, trimmed);
  if (error) return { ok: false, error };
  const color = PLAYER_COLORS.find((c) => !state.players.some((player) => player.color === c));
  if (!color) return { ok: false, error: 'lobby-full' };
  const player: Player = {
    id,
    name: trimmed,
    color,
    phone,
    token,
    joinedAt,
    tokens: START_TOKENS,
    timeline: [],
    stats: { steals: 0, right: 0 },
  };
  const { table } = state;
  // After the end the new player just waits for the next game, like in the lobby
  if (!table || state.phase === 'ended')
    return { ok: true, state: { ...state, players: [...state.players, player], undo: [] }, player };
  const drawn = drawCard(table.deck);
  if (!drawn) return { ok: false, error: 'no-cards' };
  const late: Player = { ...player, timeline: [drawn.card] };
  return {
    ok: true,
    player: late,
    state: {
      ...state,
      players: [...state.players, late],
      undo: [],
      table: { ...table, deck: drawn.deck, pending: [...table.pending, id] },
    },
  };
};

/**
 * The seat of a token.
 * @param state - Current game.
 * @param token - Token the phone sent.
 * @returns the player, or undefined for an unknown token.
 */
export const findPlayerByToken = (state: GameState, token: string): Player | undefined =>
  state.players.find((player) => player.token === token);
