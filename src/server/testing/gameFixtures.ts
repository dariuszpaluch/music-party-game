import { joinLobby } from '../game/lobby';
import { Refusal } from '../game/refusal';
import { start } from '../game/startGame';
import { newGame, type Card, type GameState, type Player } from '../game/state';

export const JOINED_AT = '2026-12-07T18:00:00.000Z';

/** A Card with the id `song-<n>`, the title `Song <n>` and the artist `Artist <n>`. */
export const card = (n: number, year: number): Card => ({
  spotifyId: `song-${n}`,
  title: `Song ${n}`,
  artist: `Artist ${n}`,
  year,
});

/** Adds a player with a phone, the id `p<n>` and the Player key `t<n>`. Throws when the rule refuses the player. */
export const join = (state: GameState, name: string, n = state.players.length + 1): GameState => {
  const result = joinLobby(state, { name, id: `p${n}`, playerKey: `t${n}`, joinedAt: JOINED_AT });

  if (!result.ok) {
    throw new Error(result.error);
  }

  return result.state;
};

/** A new Lobby. The players have the ids `p1`, `p2`, ... in the order of the names. */
export const lobby = (...names: string[]): GameState => names.reduce((state, name) => join(state, name), newGame());

/** Starts the game with no shuffle: the player after the first one begins, and the Cards come in the order of `cards`. */
export const runningGame = (state: GameState, cards: Card[]): GameState =>
  start(state, { cards, collections: [], random: () => 0 });

export const withPlayer = (state: GameState, id: string, change: Partial<Player>): GameState => ({
  ...state,
  players: state.players.map((player) => (player.id === id ? { ...player, ...change } : player)),
});

/** The code of the Refusal that `rule` throws. Throws when the rule does not refuse, and passes any other error on. */
export const refusal = (rule: () => unknown): string => {
  try {
    rule();
  } catch (error) {
    if (error instanceof Refusal) {
      return error.message;
    }

    throw error;
  }

  throw new Error('not refused');
};
