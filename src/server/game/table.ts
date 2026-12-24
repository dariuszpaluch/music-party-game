import { refuse } from './refusal';
import type { GameState, PlacingTurn, PlayingGame, StealingTurn, Table, Turn } from './state';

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

/** Refused with `not-your-turn` in any other step. */
export const placingTurnOf = ({ turn }: Table): PlacingTurn =>
  turn.step === 'placing' ? turn : refuse('not-your-turn');

/** Refused with `not-stealing` in any other step. */
export const stealingTurnOf = ({ turn }: Table): StealingTurn =>
  turn.step === 'stealing' ? turn : refuse('not-stealing');

export const withTurn = (state: PlayingGame, turn: Turn): PlayingGame => ({
  ...state,
  table: { ...state.table, turn },
});
