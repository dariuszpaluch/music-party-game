import type { MusicProblem } from '../../shared/music';
import { swapCard } from './cardsInPlay';
import type { GameState, Turn } from './state';
import { withTurn } from './table';

const isCurrent = (state: GameState, spotifyId: string, step: Turn['step']): boolean =>
  state.table?.turn.card.spotifyId === spotifyId && state.table.turn.step === step;

/** With no card left the card stays and the host sees the problem. Returns the same object when the turn moved on. */
export const skipUnavailable = (state: GameState, spotifyId: string): GameState => {
  if (!isCurrent(state, spotifyId, 'placing')) {
    return state;
  }

  return swapCard(state) ?? withTurn(state, { problem: 'song-unavailable' });
};

export const setProblem = (state: GameState, spotifyId: string, problem: MusicProblem | null): GameState =>
  state.table?.turn.card.spotifyId === spotifyId ? withTurn(state, { problem }) : state;

export const setDuration = (state: GameState, spotifyId: string, durationMs: number | null): GameState =>
  state.table?.turn.card.spotifyId === spotifyId ? withTurn(state, { durationMs }) : state;

/** Ignored before the reveal or when the turn moved on. */
export const setCover = (state: GameState, spotifyId: string, cover: string): GameState =>
  isCurrent(state, spotifyId, 'revealed') ? withTurn(state, { cover }) : state;
