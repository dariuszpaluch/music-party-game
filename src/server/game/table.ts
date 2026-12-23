import { refuse } from './refusal';
import type { GameState, Table, Turn } from './state';

/** Refused with `not-playing` when no game runs. A paused game has a table: see `unpausedTableOf`. */
export const tableOf = (state: GameState): Table =>
  state.phase === 'playing' && state.table ? state.table : refuse('not-playing');

/** Refused with `not-playing` when no game runs, then with `paused`. */
export const unpausedTableOf = (state: GameState): Table => {
  const table = tableOf(state);

  return table.paused ? refuse('paused') : table;
};

/** Null when no game runs. */
export const turnStepOf = ({ phase, table }: GameState): Turn['step'] | null =>
  phase === 'playing' && table ? table.turn.step : null;

/** Refused with `not-playing` when no game runs. */
export const withTurn = (state: GameState, change: Partial<Turn>): GameState => {
  const table = tableOf(state);

  return { ...state, table: { ...table, turn: { ...table.turn, ...change } } };
};
