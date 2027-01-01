import { randomUUID } from 'crypto';

import { deckIsEnough } from '../../shared/game';
import { refuse } from './refusal';
import type { GameState, LobbyGame } from './state';

/** The part of the rule of `startIntro` that needs no Deck. Refuses, or gives the Lobby. */
export const lobbyBeforeIntro = (state: GameState): LobbyGame => {
  if (state.phase !== 'lobby' || state.introId !== null) {
    return refuse('already-started');
  }

  if (!state.players.length) {
    return refuse('no-players');
  }

  return state;
};

/** The phase stays the Lobby. Each Intro gets a new id, so a late click of an old one changes nothing. */
export const startIntro = (state: GameState, deckSize: number): LobbyGame => {
  const lobby = lobbyBeforeIntro(state);

  if (!deckIsEnough(deckSize, lobby.players.length)) {
    return refuse('deck-empty');
  }

  return { ...lobby, introId: randomUUID() };
};

export const isIntroRunning = (state: GameState, introId: string): boolean =>
  state.phase === 'lobby' && state.introId === introId;

/** Refuses when this Intro does not run: a game runs, the host went back to the Lobby, or a new Intro runs. */
export const stopIntro = (state: GameState, introId: string): LobbyGame => {
  if (state.phase !== 'lobby') {
    return refuse('already-started');
  }

  if (state.introId !== introId) {
    return refuse('intro-over');
  }

  return { ...state, introId: null };
};
