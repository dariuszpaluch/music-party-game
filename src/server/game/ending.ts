// Ideas from Needledrop (MIT): `atTarget`, `finalRoundBy` and `scoreSides` in server.js.
import {
  DEFAULT_TARGET,
  MAX_TARGET,
  MIN_TARGET,
  START_TOKENS,
  type Standing,
} from "../../shared/game";
import { rankByScore, sameScore } from "../../shared/ranking";
import { refuse } from "./gameStore";
import type { GameState, Player } from "./state";

/** Most cards first, then more tokens. Equal on both = the same place (1, 1, 3). Players with the same score keep the join order. */
export const rankPlayers = (players: readonly Player[]): Standing[] =>
  rankByScore(players);

/** The most cards, then the most tokens. More than one means a tie. */
export const leadersOf = (players: readonly Player[]): string[] => {
  const [best] = [...players].sort(
    (a, b) => b.timeline.length - a.timeline.length || b.tokens - a.tokens,
  );
  return best
    ? players.filter((player) => sameScore(player, best)).map(({ id }) => id)
    : [];
};

/** Cards that came outside their own turn (a steal, a trade) count too. */
export const targetReached = (state: GameState): boolean => {
  const target = state.table?.target ?? state.target;
  return state.players.some((player) => player.timeline.length >= target);
};

/** The table stays for the end screen. `shared`: players who share 1st place whatever their cards (the deck ran out in a tie-break round). */
export const endGame = (
  state: GameState,
  shared: readonly string[] = [],
): GameState => {
  const rest = rankPlayers(
    state.players.filter(({ id }) => !shared.includes(id)),
  );
  return {
    ...state,
    phase: "ended",
    result: [
      ...state.players
        .filter(({ id }) => shared.includes(id))
        .map(({ id }) => ({ playerId: id, place: 1 })),
      ...rest.map((standing) => ({
        ...standing,
        place: standing.place + shared.length,
      })),
    ],
  };
};

export const setTarget = (state: GameState, target: number): GameState => {
  if (state.phase !== "lobby") return refuse("already-started");
  return {
    ...state,
    target: Math.min(MAX_TARGET, Math.max(MIN_TARGET, target)),
  };
};

/**
 * "Zagraj jeszcze raz" (end screen) and "Zakończ grę" (during the game): back to the lobby with the same players,
 * editions and target. Timelines, tokens and stats start again, the removed seats are forgotten, and late players are
 * normal players now.
 */
export const restart = (state: GameState): GameState => {
  if (state.phase === "lobby") return refuse("not-playing");
  return {
    phase: "lobby",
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
