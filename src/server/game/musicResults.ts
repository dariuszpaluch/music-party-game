import type { MusicProblem } from '../../shared/music';
import { swapCard } from './cardsInPlay';
import type { GameState, PlayingGame, Turn } from './state';
import { withTurn } from './table';

const isCurrent = ({ table: { turn } }: PlayingGame, spotifyId: string, step: Turn['step']): boolean =>
  turn.card.spotifyId === spotifyId && turn.step === step;

/** With no card left the card stays and the host sees the problem. Returns the same object when the turn moved on. */
export const skipUnavailable = (state: PlayingGame, spotifyId: string): PlayingGame => {
  if (!isCurrent(state, spotifyId, 'placing')) {
    return state;
  }

  return swapCard(state) ?? withTurn(state, { problem: 'song-unavailable' });
};

/** Ignored when no game runs or when the turn moved on. */
export const setProblem = (state: GameState, spotifyId: string, problem: MusicProblem | null): GameState =>
  state.phase === 'playing' && state.table.turn.card.spotifyId === spotifyId ? withTurn(state, { problem }) : state;

/** Ignored when no game runs or when the turn moved on. */
export const setDuration = (state: GameState, spotifyId: string, durationMs: number | null): GameState =>
  state.phase === 'playing' && state.table.turn.card.spotifyId === spotifyId ? withTurn(state, { durationMs }) : state;

/** Ignored when no game runs, before the reveal or when the turn moved on. */
export const setCover = (state: GameState, spotifyId: string, cover: string): GameState =>
  state.phase === 'playing' && isCurrent(state, spotifyId, 'revealed') ? withTurn(state, { cover }) : state;
