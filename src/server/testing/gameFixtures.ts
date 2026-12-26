import { joinLobby } from '../game/lobby';
import { changePlayer } from '../game/players';
import { Refusal } from '../game/refusal';
import { start } from '../game/startGame';
import { newGame, type Card, type GameState, type Player, type PlayingGame, type StartedGame } from '../game/state';

export const JOINED_AT = '2026-12-07T18:00:00.000Z';

/** A Card with the id and the Spotify id `song-<n>`, the title `Song <n>` and the artist `Artist <n>`. */
export const card = (n: number, year: number): Card => ({
  songId: `song-${n}`,
  sources: { spotifyId: `song-${n}` },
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
export const lobby = (...names: string[]): GameState =>
  names.reduce<GameState>((state, name) => join(state, name), newGame());

/** Starts the game with no shuffle: the player after the first one begins, and the Cards come in the order of `cards`. */
export const runningGame = (state: GameState, cards: Card[]): PlayingGame =>
  start(state, { cards, collections: [], random: () => 0 });

/** Throws in the Lobby. */
export const startedGame = (state: GameState): StartedGame => {
  if (state.phase === 'lobby') {
    throw new Error('no game was started');
  }

  return state;
};

export const withPlayer = <Game extends GameState>(state: Game, id: string, change: Partial<Player>): Game =>
  changePlayer(state, id, (player) => ({ ...player, ...change }));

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
