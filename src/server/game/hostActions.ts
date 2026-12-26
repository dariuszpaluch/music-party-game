import type { GameError } from '../../shared/game';
import { swapCard } from './cardsInPlay';
import { freezeDeadline, resumeDeadline } from './deadline';
import { deckIsEmpty } from './deck';
import { findPlayer } from './players';
import { refuse } from './refusal';
import type { GameState, PlayingGame, Turn } from './state';
import { playingGame } from './table';
import { takeBackSong } from './takeBackSong';

/** Freezes the steal window and the turn clock (the time left is kept); resume sets new deadlines. */
export const setPaused = (state: GameState, paused: boolean, nowMs: number = Date.now()): PlayingGame => {
  const game = playingGame(state);
  const { table } = game;

  if (table.paused === paused) {
    return game;
  }

  const { turn } = table;
  const pause = paused ? freezeDeadline : resumeDeadline;
  const withClock = <Step extends Turn>(step: Step): Step => ({
    ...step,
    clock: step.clock && pause(step.clock, nowMs),
  });
  const withWindow = (step: Turn): Turn =>
    step.step === 'stealing' && !step.thief?.selecting
      ? { ...step, stealWindow: pause(step.stealWindow, nowMs) }
      : step;

  return { ...game, table: { ...table, paused, turn: withWindow(withClock(turn)) } };
};

const omitRefusal = (state: PlayingGame): GameError | null => {
  const { table } = state;

  if (table.paused) {
    return 'paused';
  }

  if (!findPlayer(state, table.turn.playerId)) {
    return 'no-player';
  }

  return deckIsEmpty(table) ? 'deck-empty' : null;
};

/** If `omitSong` is possible now. A Card that still loads counts as a Card of the Deck. */
export const canOmitSong = (state: PlayingGame): boolean => !omitRefusal(state);

/**
 * The same player gets the next Card, free, and what the old Song gave or cost is taken back (`takeBackSong`). Works in
 * every step of the Turn. The caller must also add the Song to the Switched-off songs (`songs/`).
 */
export const omitSong = (state: PlayingGame): PlayingGame => {
  const code = omitRefusal(state);

  return code ? refuse(code) : (swapCard(takeBackSong(state)) ?? refuse('deck-empty'));
};

export const requirePhoneless = (state: GameState, playerId: string): void => {
  const player = findPlayer(state, playerId) ?? refuse('no-player');

  if (player.phone) {
    refuse('has-phone');
  }
};
