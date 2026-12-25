import type { MusicProblem } from '../../shared/music';
import { swapCard } from './cardsInPlay';
import type { GameState, PlayingGame } from './state';
import { withTurn } from './table';

/**
 * Only the placing step swaps the Card. In the other steps, and with no Card left, the Card stays and the host sees the
 * problem. Returns the same object when the turn moved on. Throws `CardStillLoads` when the swap needs a Card that is
 * not loaded yet.
 */
export const skipUnavailable = (state: PlayingGame, spotifyId: string): PlayingGame => {
  const { turn } = state.table;

  if (turn.card.spotifyId !== spotifyId) {
    return state;
  }

  return (
    (turn.step === 'placing' ? swapCard(state) : undefined) ?? withTurn(state, { ...turn, problem: 'song-unavailable' })
  );
};

/** Ignored when no game runs or when the turn moved on. */
export const setProblem = (state: GameState, spotifyId: string, problem: MusicProblem | null): GameState =>
  state.phase === 'playing' && state.table.turn.card.spotifyId === spotifyId
    ? withTurn(state, { ...state.table.turn, problem })
    : state;

/** Ignored when no game runs or when the turn moved on. */
export const setDuration = (state: GameState, spotifyId: string, durationMs: number | null): GameState =>
  state.phase === 'playing' && state.table.turn.card.spotifyId === spotifyId
    ? withTurn(state, { ...state.table.turn, durationMs })
    : state;

/** Ignored when no game runs, before the reveal or when the turn moved on. */
export const setCover = (state: GameState, spotifyId: string, cover: string): GameState => {
  if (state.phase !== 'playing') {
    return state;
  }

  const { turn } = state.table;

  return turn.step === 'revealed' && turn.card.spotifyId === spotifyId ? withTurn(state, { ...turn, cover }) : state;
};
