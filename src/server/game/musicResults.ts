import type { MusicProblem } from '../../shared/music';
import { swapCard } from './cardsInPlay';
import type { GameState, PlayingGame } from './state';
import { withTurn } from './table';

/**
 * Only the placing step swaps the Card. In the other steps, and with no Card left, the Card stays and the host sees the
 * problem. Returns the same object when the turn moved on. Throws `CardStillLoads` when the swap needs a Card that is
 * not loaded yet.
 */
export const skipUnavailable = (state: PlayingGame, songId: string): PlayingGame => {
  const { turn } = state.table;

  if (turn.card.songId !== songId) {
    return state;
  }

  return (
    (turn.step === 'placing' ? swapCard(state) : undefined) ?? withTurn(state, { ...turn, problem: 'song-unavailable' })
  );
};

/** Ignored when no game runs or when the turn moved on. */
export const setProblem = (state: GameState, songId: string, problem: MusicProblem | null): GameState =>
  state.phase === 'playing' && state.table.turn.card.songId === songId
    ? withTurn(state, { ...state.table.turn, problem })
    : state;

/** Ignored when no game runs or when the turn moved on. */
export const setDuration = (state: GameState, songId: string, durationMs: number | null): GameState =>
  state.phase === 'playing' && state.table.turn.card.songId === songId
    ? withTurn(state, { ...state.table.turn, durationMs })
    : state;

/** Ignored when no game runs, before the reveal or when the turn moved on. */
export const setCover = (state: GameState, songId: string, cover: string | null): GameState => {
  if (state.phase !== 'playing') {
    return state;
  }

  const { turn } = state.table;

  return turn.step === 'revealed' && turn.card.songId === songId ? withTurn(state, { ...turn, cover }) : state;
};
