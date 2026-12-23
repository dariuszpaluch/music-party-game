import { refuse } from './refusal';
import type { GameState, PlayingGame, Table, Turn } from './state';

/** Refused with `not-playing` when no game runs. A paused game runs: see `unpausedTableOf`. */
export const playingGame = (state: GameState): PlayingGame =>
  state.phase === 'playing' ? state : refuse('not-playing');

/** Refused with `paused`. */
export const unpausedTableOf = ({ table }: PlayingGame): Table => (table.paused ? refuse('paused') : table);

/** False when no game runs. */
export const isPaused = (state: GameState): boolean => state.phase === 'playing' && state.table.paused;

/** Null in the lobby. An ended game keeps its last Turn. */
export const turnOf = (state: GameState): Turn | null => (state.phase === 'lobby' ? null : state.table.turn);

/** Null when no game runs. */
export const turnStepOf = (state: GameState): Turn['step'] | null =>
  state.phase === 'playing' ? state.table.turn.step : null;

export const withTurn = (state: PlayingGame, change: Partial<Turn>): PlayingGame => ({
  ...state,
  table: { ...state.table, turn: { ...state.table.turn, ...change } },
});
