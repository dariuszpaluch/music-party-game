// The end of the game: when it ends, who won, and the way back to the lobby. Pure rules like the rest of `game/`.
// Ideas from Needledrop (MIT): `atTarget`, `finalRoundBy` and `scoreSides` in server.js.
import { DEFAULT_TARGET, MAX_TARGET, MIN_TARGET, START_TOKENS, type Standing } from '../../shared/game';
import { refuse } from './gameStore';
import type { GameState, Player } from './state';

/**
 * Whether the first player scores the same as the second: same cards, same tokens.
 * @param a - A player.
 * @param b - Another player.
 */
const sameScore = (a: Player, b: Player): boolean => a.timeline.length === b.timeline.length && a.tokens === b.tokens;

/**
 * The final ranking: most cards first, then more tokens. Equal on both = the same place (1, 1, 3). Players with the
 * same score keep the join order.
 * @param players - Everyone at the table (a removed player is not in the list).
 * @returns one standing per player, best first.
 */
export const rankPlayers = (players: readonly Player[]): Standing[] => {
  const sorted = [...players].sort((a, b) => b.timeline.length - a.timeline.length || b.tokens - a.tokens);
  return sorted.map((player) => ({
    playerId: player.id,
    place: sorted.findIndex((other) => sameScore(other, player)) + 1,
  }));
};

/**
 * Whether a player has reached the target. Cards that came outside their own turn (a steal, a trade) count too.
 * @param state - Current game.
 * @returns true when the round that runs is the last one.
 */
export const targetReached = (state: GameState): boolean => {
  const target = state.table?.target ?? state.target;
  return state.players.some((player) => player.timeline.length >= target);
};

/**
 * Finishes the game: the phase is `ended` and the ranking is saved. The table stays for the end screen.
 * @param state - Game with a table.
 * @returns the ended game.
 */
export const endGame = (state: GameState): GameState => ({
  ...state,
  phase: 'ended',
  result: rankPlayers(state.players),
});

/**
 * Sets the target cards of the next game.
 * @param state - The lobby.
 * @param target - Wanted target; kept between the limits.
 * @returns the lobby with the target.
 * @throws HttpError 400 `already-started` after the start.
 */
export const setTarget = (state: GameState, target: number): GameState => {
  if (state.phase !== 'lobby') return refuse('already-started');
  return { ...state, target: Math.min(MAX_TARGET, Math.max(MIN_TARGET, target)) };
};

/**
 * "Zagraj jeszcze raz" (end screen) and "Zakończ grę" (during the game): back to the lobby with the same players,
 * editions and target. Timelines, tokens and stats start again, the removed seats are forgotten, and late players are
 * normal players now.
 * @param state - The running or ended game.
 * @returns the lobby.
 * @throws HttpError 400 `not-playing` in the lobby.
 */
export const restart = (state: GameState): GameState => {
  if (state.phase === 'lobby') return refuse('not-playing');
  return {
    phase: 'lobby',
    players: state.players.map((player) => ({
      ...player,
      tokens: START_TOKENS,
      timeline: [],
      stats: { steals: 0, right: 0 },
    })),
    removed: [],
    table: null,
    target: state.table?.target ?? DEFAULT_TARGET,
    settings: state.settings,
    result: null,
    undo: [],
  };
};
